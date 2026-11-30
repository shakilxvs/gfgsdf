# XVSTASK Firebase Authentication Migration

**Status:** Implementation prepared on `feature/firebase-auth-migration`. Not merged or enabled in production yet.  
**Firebase project:** `xvstask`  
**Production app:** https://task.shakilxvs.com  
**Production branch:** `taskxvs-production`

## 1. Goal and architecture

Firebase Authentication becomes the identity provider for email/password and Google sign-in. PostgreSQL remains the source of truth for XVSTASK workspace profiles, roles, active status, and business assignments.

- Firebase stores and verifies the user's authentication credentials.
- PostgreSQL keeps the existing `users.id`, username, display name, email, role, active status, token version, and business assignments.
- A Firebase Auth UID is deliberately set to the matching PostgreSQL user UUID.
- Every Firebase login is verified by the server and must match an active PostgreSQL profile by both UID and email.
- There is no public registration. Only a user who has a pre-existing XVSTASK profile can receive an application session.

This is an identity migration, not a migration of tasks, businesses, attachments, WhatsApp history, or other workspace data.

## 2. Current account mapping

The current production database has three member profiles. The owner is currently authenticated separately through the Render environment and is not yet a PostgreSQL user row.

| Role | Username | Display name | Email | Existing access |
|---|---|---|---|---|
| Owner | `shakilxvs` | Shakil | `shakilxvs@gmail.com` | All businesses |
| Member | `shlomock` | Shlomo Kornfeld | `kornfeldshlomo@gmail.com` | Casabella, Hug & Home, Pellishoes, Shlomo C K Group, V3PL (read/write) |
| Member | `orji` | Ugo Orji | `fancyherhairceo@gmail.com` | FancyHerHair (read only) |
| Member | `aurora` | Aurora Dionis | `aurora.dionis@gmail.com` | Aurora Dionis (read only) |

No passwords are stored in this document or in source control.

## 3. Password preservation

Existing member password hashes are generated using Node.js `crypto.scryptSync(password, saltBytes, 64)` with its standard parameters:

- Cost `N = 16384`
- Block size `r = 8`
- Parallelization `p = 1`
- Derived key length `64 bytes`

The migration script imports the existing binary hashes and salt bytes into Firebase Auth using `STANDARD_SCRYPT`. It does not need the members' plaintext passwords.

The owner password hash and salt are read from the current Render environment. The owner Firebase UID is a deterministic UUID derived from the Firebase project ID and owner email, so a rerun targets the same identity.

The migration script is idempotent:
- Same UID and email already in Firebase: reuse the identity and reconcile display name/disabled state.
- Same email with a different UID, or same UID with a different email: stop with a conflict instead of silently reassigning an identity.
- Partially imported accounts: a rerun only imports the remaining missing identities.
- The script has a dry-run mode by default. Applying changes requires both `--apply` and `CONFIRM_FIREBASE_AUTH_MIGRATION=XVSTASK`.

## 4. Login experience

The prepared login page supports:

1. Username or email plus password.
2. Continue with Google.
3. Forgot password, using the entered username or email.
4. Contact link to https://shakilxvs.com/contact, labelled `Contact @shakilxvs`.

Password reset uses Firebase's email action flow. The UI returns a generic response whether or not an account exists, avoiding account enumeration.

Google popup sign-in obtains a Firebase ID token. The server verifies the token with the Firebase Admin SDK, then checks the exact Firebase UID and email against an active PostgreSQL profile. An unapproved Google identity is not granted a workspace session; a newly-created unapproved identity is cleaned up.

When a Google email already belongs to a password account, the login page offers account linking after the user enters the current password. This avoids creating a second XVSTASK profile.

## 5. Team access management

PostgreSQL remains authoritative for roles and business permissions.

- `/api/admin/users` lists only members, not the owner.
- Creating a member creates a Firebase user and a PostgreSQL profile with the same UUID.
- Editing a member synchronizes display name, email, and active/disabled state.
- Deleting a member removes the PostgreSQL profile and then removes the matching Firebase identity.
- Business assignments remain in `business_assignments`; their IDs and permissions are not migrated or regenerated.
- When Firebase is active, owner-managed password changes are not performed by the member editor. Members use the Forgot password flow so Firebase remains the password authority.
- New passwords for newly-created members must be at least six characters. Existing imported passwords are retained as hashes and can be changed using Firebase password recovery.

## 6. Required Render environment

The production Render service needs the following variables:

| Variable | Purpose |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Full JSON service-account credential for project `xvstask`. Store as a Render secret only. |
| `OWNER_EMAIL` | Owner email used to create/map the owner profile. |
| `OWNER_DISPLAY_NAME` | Optional display name; defaults to `Shakil`. |
| `FIREBASE_AUTH_MIGRATE_ON_START` | One-time import switch. Set to `true` only during the import stage, while Firebase login remains disabled. |
| `FIREBASE_AUTH_ENABLED` | Final authentication switch. Keep `false` until all four Firebase identities and the owner profile have been verified. |

Existing Render variables `DATABASE_URL`, `OWNER_LOGIN_ID`, `OWNER_PASSWORD_SALT`, `OWNER_PASSWORD_HASH`, and `SESSION_SECRET` are reused by the migration script and application. Do not copy their values into GitHub or this file.

**Never commit `FIREBASE_SERVICE_ACCOUNT_JSON` or a service-account JSON file to the repository.** It grants administrative control over Firebase Authentication.

## 7. Firebase Console configuration

Email/Password and Google sign-in providers are enabled in Firebase Authentication.

Before enabling Google sign-in on the production site, confirm that the Firebase Authentication **Authorized domains** list includes:

```text
task.shakilxvs.com
```

Keep the Firebase web app's existing `authDomain` as `xvstask.firebaseapp.com` unless a Firebase Hosting custom auth domain is configured separately.

The web app configuration in `src/firebaseConfig.js` contains only the public Firebase web-app settings. It is not a service-account credential.

The Express Content Security Policy has been extended for the Firebase Auth endpoints, Google API loader, and Firebase auth iframe domain.

## 8. Safe deployment sequence

Do not turn on Firebase login before the database profile and all Firebase identities are ready.

1. Review and merge the Firebase auth implementation to `taskxvs-production` only after the CI checks pass. The existing `FIREBASE_AUTH_ENABLED` default remains `false`, so legacy login continues to work.
2. Apply `db/migrations/20261130_firebase_auth.sql` to the production Neon database. It expands the role check to allow `owner` and adds a unique, case-insensitive email index. It does not delete or rewrite any user or assignment rows.
3. Add the Firebase service-account JSON as the Render secret `FIREBASE_SERVICE_ACCOUNT_JSON`, and set `OWNER_EMAIL` to the current owner email. Do not set `FIREBASE_AUTH_ENABLED` yet.
4. Set `FIREBASE_AUTH_MIGRATE_ON_START=true`. The service runs `scripts/migrateFirebaseAuth.js --apply` during startup. The migration runs before the web server begins listening, but import failure is caught and legacy login remains active.
5. Confirm the Render startup log reports a verified migration, Firebase Console contains all four UIDs/emails, and PostgreSQL contains the owner profile with role `owner`. Verify the existing three member UUIDs and business assignments are unchanged.
6. Set `FIREBASE_AUTH_MIGRATE_ON_START=false` and `FIREBASE_AUTH_ENABLED=true`. The startup guard verifies that the active owner profile has a matching Firebase Auth identity before serving requests.
7. Test owner/member username login, email login, Google sign-in for each allowed account, password-reset email, team member create/edit/disable/delete, and read/write business boundaries.
8. Keep the old PostgreSQL password hashes during the initial stabilization period for rollback reference. Once Firebase login is stable, decide whether to remove those legacy hash fields in a separate migration.

The schema migration was tested on a disposable Neon migration branch and then applied to the production Neon database on November 30, 2026. Production verification confirmed:
- The `users_role_check` constraint now permits `member` and `owner`.
- The case-insensitive unique email index exists.
- The existing database still contains 3 member profiles, 7 business assignments, and 0 owner profiles.
- No user rows, passwords, or business assignments were changed by this schema-only step.

The owner PostgreSQL profile and Firebase Auth accounts are still pending the Admin SDK credential and the one-time import.

## 9. Rollback and operational boundaries

- If the account import fails, leave `FIREBASE_AUTH_ENABLED=false`. Legacy login remains available.
- If owner identity verification fails at startup while Firebase is enabled, the app refuses to start rather than allowing a partial owner migration.
- To return to legacy login before users change their Firebase passwords, set `FIREBASE_AUTH_ENABLED=false` and redeploy/restart.
- After a member changes their password through Firebase recovery, their old PostgreSQL hash is stale. A later rollback to legacy password authentication would require a deliberate credential reset/reconciliation. Do not assume the old hash will still work.
- Do not delete or recreate existing PostgreSQL members during the migration. Their UUIDs anchor their business assignments and activity history.
- Do not migrate the WhatsApp worker, Neon project, task/business data, or V3PL infrastructure as part of this authentication change.

## 10. Code references

- `src/firebaseConfig.js`: public Firebase web-app configuration.
- `src/firebaseClient.js`: Firebase browser Auth initialization and Google provider.
- `server.js`: Firebase Admin initialization, username/email password login, Google ID-token verification, password reset, session mapping, and team-account synchronization.
- `scripts/migrateFirebaseAuth.js`: dry-run and confirmed user import.
- `db/migrations/20261130_firebase_auth.sql`: production schema change.
- `.github/workflows/taskxvs-checks.yml`: Node 22, regression tests, frontend build, backend/Firebase syntax checks, and worker checks.

No production users have been moved and no production login flag has been enabled by this implementation branch yet.
