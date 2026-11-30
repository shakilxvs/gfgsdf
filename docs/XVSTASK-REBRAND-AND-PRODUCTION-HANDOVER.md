# XVSTASK Rebrand and Production Handover

**Status:** Completed  
**Last updated:** 2026-11-30  
**Audience:** Developers maintaining, deploying, or extending XVSTASK

This document records the November 30, 2026 rebrand release and the infrastructure decisions made to keep the existing live application and WhatsApp worker working.

## 1. Executive summary

The customer-facing product name was changed to **XVSTASK**. The release updated the visible brand, browser metadata, notification wording, package metadata, and related documentation.

The release was intentionally kept separate from the unfinished MCP connector work. No production database rename, database schema migration, credential rotation, or Render service rename was performed.

**Important:** XVSTASK is the product name. Some internal production identifiers still use `taskxvs`. Those are compatibility-sensitive infrastructure names, not unfinished customer-facing copy.

## 2. Current production map

| Area | Current value | Notes |
|---|---|---|
| Product / customer-facing brand | `XVSTASK` | Use this in UI copy and new user-facing documentation. |
| Public application URL | https://task.shakilxvs.com | Custom domain. |
| Render primary URL | https://taskxvs.onrender.com | Existing Render URL. |
| GitHub repository | https://github.com/shakilxvs/gfgsdf | Application source. |
| Production deploy branch | `taskxvs-production` | Render deploys this branch. |
| GitHub default branch | `main` | This is not the configured Render production branch. |
| Render service name | `taskxvs` | Internal service identifier intentionally retained. |
| Production PostgreSQL database | `taskxvs` | Intentionally not renamed. |
| Application package name | `xvstask` | `package.json` metadata. |
| Node runtime | Node.js 20 or newer | Also declared in `package.json`. |

The production Render service is configured to build with:

```sh
npm install && npm run build
```

and start with:

```sh
node server.js
```

The Render configuration is stored in `.render/taskxvs.yaml`. Its service name and branch are infrastructure settings and should not be changed as part of a normal copy or branding update.

## 3. What changed in the rebrand release

The production release was made through [PR #38](https://github.com/shakilxvs/gfgsdf/pull/38), titled **chore: rebrand TaskXVS to XVSTASK**.

- Release branch: `release/xvstask-rebrand`
- Target branch: `taskxvs-production`
- Merge commit: `a7537bc1ac54023574afeebe0d410fe7a5e2e969`
- Merge method: squash merge
- Deployment: Render deployment `dep-dc6oc8l9el5s73dvi2m0`
- Render deployment result: `live`
- Render completion time: `2026-11-30 14:21:16 UTC`

### Files changed

| File | Change |
|---|---|
| `src/App.jsx` | Updated the application sidebar and login wordmark, plus user-facing TaskXVS references in areas such as WhatsApp settings, attachment preview, and account deletion messaging. |
| `index.html` | Updated the browser page title and meta description to XVSTASK. |
| `server.js` | Updated user-facing server copy, including email headings/subjects/CTAs, deadline reminder wording, WhatsApp message CTAs, connection and reconnect messages, and startup/configuration log labels. |
| `package.json` | Changed the package name from `shlomo-task-manager` to `xvstask`. Dependencies and scripts were not intentionally changed by this rebrand. |
| `README.md` | Changed the project heading to XVSTASK. |
| `src/styles.css` | Updated branding-related comments only. No visual rules or layout behavior were intentionally changed. |

### Attachment storage note

The Cloudinary folder prefix for **new** task attachments was changed to:

```text
XVSTASK/Task Attachments
```

This changes the destination used for future uploads. Existing attachment records and their stored Cloudinary identifiers were not rewritten, moved, or deleted.

### What this release did not change

- Application business workflows, task behavior, permissions, or database schema.
- Production PostgreSQL database name or data.
- Render service ID, internal service name, production branch, or existing public URLs.
- Database roles, worker protocol, GitHub Actions secret values, browser session behavior, or existing Cloudinary asset identifiers.
- MCP connector implementation.

## 4. Database status: production versus sandbox

There are two different database states. Do not confuse them.

### Production database

The live application database is still named:

```text
taskxvs
```

It was **not** renamed during the branding release. The production database name is referenced by the running web application and the scheduled WhatsApp worker. Renaming it without coordinating every connection would risk breaking live requests or background processing.

The known compatibility-sensitive names include:

- Production database: `taskxvs`
- Application role: `taskxvs_app`
- WhatsApp worker role: `taskxvs_whatsapp_worker`
- GitHub Actions worker secret name: `TASKXVS_WHATSAPP_DATABASE_URL`

The secret name is documented for configuration reference only. Never place secret values or connection strings in this repository.

### Isolated Neon MCP sandbox

A separate development sandbox database **was** renamed successfully:

| Setting | Value |
|---|---|
| Neon project ID | `blue-forest-29308991` |
| Sandbox branch | `taskxvs-mcp-sandbox-2026-11-28` |
| Sandbox branch ID | `br-mute-bar-bijqkjob` |
| Database name after rename | `xvstask` |
| Connected role | `taskxvs_app` |

Post-rename verification found **9 businesses** and **60 tasks** in that sandbox. The table data was preserved.

The sandbox function was also renamed:

```sql
-- Old name
public.shlomo_seed_business_categories()

-- New name
public.xvstask_seed_business_categories()
```

A follow-up check found no remaining public functions with `shlomo` in their function names in that sandbox.

These sandbox changes do not mean the production database was renamed.

## 5. Why the production database was left alone

A safe production database rename is a coordinated cutover, not a search-and-replace operation.

At minimum, a future production rename would need to account for:

1. A verified backup and restore/rollback plan.
2. The Render web service database connection setting, including its `DATABASE_URL`.
3. The GitHub Actions WhatsApp worker secret `TASKXVS_WHATSAPP_DATABASE_URL`.
4. Active database connections, app connection pools, and scheduled worker runs.
5. The application role and worker role permissions on the destination database.
6. Post-cutover checks for login, business/task reads and writes, attachments, notifications, and WhatsApp worker processing.

Plan a maintenance window if connections must be interrupted. Keep a tested rollback route. Do not rename the production database directly in Neon without first coordinating the application and worker connection changes.

The Render service's internal name `taskxvs` was also retained. Renaming an internal service identifier is a separate infrastructure task and is not required for the customer-facing rebrand.

## 6. Deployment and verification record

The rebrand PR's GitHub Actions checks completed successfully. The recorded workflow run was **46437675085**.

The successful checks included:

```sh
npm install --no-audit --no-fund
npm test
npm run build
node --check server.js
npm install --prefix whatsapp-worker --no-audit --no-fund
node --check whatsapp-worker/worker.js
node --check whatsapp-worker/handoff.js
node --check whatsapp-worker/watchdog.js
```

The worker workflow also verified the PostgreSQL ESM import:

```sh
cd whatsapp-worker
node --input-type=module -e "import pg from 'pg'; if (typeof pg.Pool !== 'function') throw new Error('pg.Pool import failed')"
```

After merge, Render reported the deployment as live. Runtime logs included:

```text
XVSTASK listening on 10000
Your service is live
Available at your primary URL https://task.shakilxvs.com
```

The application remains on the existing domain. No DNS migration was part of this work.

## 7. Developer workflow for future application changes

### Work against the correct branch

The repository's default branch is `main`, but the Render production service is configured to deploy from `taskxvs-production`.

For changes intended for the live application:

1. Start from the latest `taskxvs-production`.
2. Create a focused feature or fix branch.
3. Run the relevant tests and build locally.
4. Open a pull request targeting `taskxvs-production`, not `main`.
5. Review the diff for unintended changes to database identifiers, worker configuration, or customer data.
6. Merge only after the appropriate checks pass.
7. Confirm the Render deployment is live and inspect startup/runtime logs.

### Standard local checks

From the repository root:

```sh
npm install
npm test
npm run build
node --check server.js
```

For WhatsApp worker changes:

```sh
npm install --prefix whatsapp-worker
node --check whatsapp-worker/worker.js
node --check whatsapp-worker/handoff.js
node --check whatsapp-worker/watchdog.js
```

The GitHub Actions workflow `.github/workflows/taskxvs-checks.yml` runs the application regression tests, frontend build, backend syntax check, WhatsApp worker install/syntax checks, and PostgreSQL import check on matching pull requests.

**Workflow filter note:** The current checks workflow is path-filtered to application source, server, worker, package, Vite, and workflow files. A documentation-only change may therefore have no code-check run. Do not interpret a skipped workflow on a docs-only PR as a fresh application test.

### Render auto-deploy

The Render service is configured for commit-triggered auto-deploys from `taskxvs-production`. A merged commit on that branch can therefore trigger a Render build even when the change is documentation-only. Keep this in mind when choosing where to make documentation-only updates.

## 8. Separate unfinished work: MCP connector

[MCP connector PR #37](https://github.com/shakilxvs/gfgsdf/pull/37) is separate from the completed branding release.

As of this handover:

- PR #37 remains open and in draft state.
- It has not been merged or deployed to production.
- Production OAuth authorization and the complete end-to-end production integration are not finished.
- The isolated Neon sandbox work described above belongs to that development effort, not the production application.

Do not merge or deploy PR #37 simply to complete the branding. It needs its own implementation, security review, database end-to-end verification, and release approval.

## 9. Legacy identifiers and other Render services

Some identifiers still contain `taskxvs` or older `shlomo` wording. This is expected where they identify existing infrastructure, workflow files, roles, database objects outside the sandbox, or historical records.

Two other Render service entries, `shlomotask` and `shlomo-task-manager`, were observed separately from the production service and were not modified as part of this release. Verify ownership, traffic, domains, and dependencies before changing or removing either service.

Do not perform a global blind replacement of `taskxvs` or `shlomo`. First determine whether each occurrence is customer-facing copy, an internal identifier, a historical reference, or an active integration contract.

## 10. Source of truth

For future maintenance, use these references:

- [Production rebrand PR #38](https://github.com/shakilxvs/gfgsdf/pull/38)
- [Production merge commit](https://github.com/shakilxvs/gfgsdf/commit/a7537bc1ac54023574afeebe0d410fe7a5e2e969)
- [Unfinished MCP connector PR #37](https://github.com/shakilxvs/gfgsdf/pull/37)
- [Render production service](https://dashboard.render.com/web/srv-dc2mcp5g1s2s7399nm80)
- [Live XVSTASK application](https://task.shakilxvs.com)

Never commit production credentials, database URLs, access tokens, or secret values to the repository.
