import crypto from "node:crypto";
import pg from "pg";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FIREBASE_CONFIG } from "../src/firebaseConfig.js";

const PROJECT_ID = "xvstask";
const STANDARD_SCRYPT = {
  algorithm: "STANDARD_SCRYPT",
  // Existing hashes are produced by Node crypto.scryptSync defaults:
  // N=16384, r=8, p=1, output length=64 bytes.
  memoryCost: 16384,
  parallelization: 1,
  blockSize: 8,
  derivedKeyLength: 64
};

const APPLY = process.argv.includes("--apply");
if (APPLY && process.env.CONFIRM_FIREBASE_AUTH_MIGRATION !== "XVSTASK") {
  throw new Error("For safety, set CONFIRM_FIREBASE_AUTH_MIGRATION=XVSTASK before using --apply.");
}

function requiredEnv(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function stableOwnerUid(email) {
  const bytes = crypto.createHash("sha256").update(`${PROJECT_ID}:${email.toLowerCase()}`).digest().subarray(0, 16);
  // Keep a deterministic UUID-shaped Firebase UID so this script is safe to retry.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

function isUserNotFound(error) {
  return error?.code === "auth/user-not-found";
}

async function findAuthUser(auth, uid, email) {
  let byUid = null;
  try { byUid = await auth.getUser(uid); }
  catch (error) { if (!isUserNotFound(error)) throw error; }

  let byEmail = null;
  try { byEmail = await auth.getUserByEmail(email); }
  catch (error) { if (!isUserNotFound(error)) throw error; }

  if (byUid && byUid.email?.toLowerCase() !== email.toLowerCase()) {
    throw new Error(`Firebase UID collision for workspace user ${uid}. No account was changed.`);
  }
  if (byEmail && byEmail.uid !== uid) {
    throw new Error(`Firebase email ${email} already belongs to a different UID. No account was changed.`);
  }
  return byUid;
}

function encodeJwtPart(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

async function getGoogleAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    encodeJwtPart({ alg: "RS256", typ: "JWT" }),
    encodeJwtPart({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/identitytoolkit",
      aud: serviceAccount.token_uri,
      iat: now,
      exp: now + 3600
    })
  ].join(".");
  const signature = crypto.sign("RSA-SHA256",Buffer.from(unsigned),serviceAccount.private_key).toString("base64url");
  const assertion = `${unsigned}.${signature}`;
  const response = await fetch(serviceAccount.token_uri,{
    method:"POST",
    headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({
      grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const payload = await response.json().catch(()=>({}));
  if(!response.ok||!payload.access_token){
    throw new Error("Google service-account token exchange failed: "+String(payload.error||payload.error_description||response.status));
  }
  return payload.access_token;
}

async function ensureAuthorizedDomains(serviceAccount) {
  const token = await getGoogleAccessToken(serviceAccount);
  const endpoint = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT_ID}/config`;
  const headers = {Authorization:`Bearer ${token}`,"Content-Type":"application/json"};
  const currentResponse = await fetch(endpoint,{headers});
  const current = await currentResponse.json().catch(()=>({}));
  if(!currentResponse.ok){
    throw new Error("Could not read Firebase Auth authorized domains: "+String(current.error?.message||currentResponse.status));
  }
  const required = ["task.shakilxvs.com","taskxvs.onrender.com"];
  const existing = Array.isArray(current.authorizedDomains)?current.authorizedDomains:[];
  const next = [...existing];
  for(const domain of required)if(!next.includes(domain))next.push(domain);
  const added = required.filter(domain=>!existing.includes(domain));
  if(!added.length){
    console.log("Firebase Auth authorized domains already include the XVSTASK production hosts.");
    return;
  }
  const updateUrl = new URL(endpoint);
  updateUrl.searchParams.set("updateMask","authorizedDomains");
  const updateResponse = await fetch(updateUrl,{
    method:"PATCH",
    headers,
    body:JSON.stringify({name:`projects/${PROJECT_ID}/config`,authorizedDomains:next})
  });
  const updated = await updateResponse.json().catch(()=>({}));
  if(!updateResponse.ok){
    throw new Error("Could not add XVSTASK production domains to Firebase Auth: "+String(updated.error?.message||updateResponse.status));
  }
  console.log("Added XVSTASK production domains to Firebase Auth: "+added.join(", "));
}

async function verifyStandardScryptImport(auth) {
  const uid = crypto.randomUUID();
  const password = crypto.randomBytes(32).toString("base64url");
  const salt = crypto.randomBytes(32);
  const passwordHash = crypto.scryptSync(password,salt,64);
  const email = `xvstask-scrypt-check-${uid}@example.net`;
  let imported = false;
  try {
    const result = await auth.importUsers([{
      uid,
      email,
      passwordHash,
      passwordSalt: salt,
      emailVerified: false,
      disabled: false
    }], { hash: STANDARD_SCRYPT });
    if (result.failureCount || result.successCount !== 1) {
      throw new Error("Firebase rejected the temporary STANDARD_SCRYPT compatibility test account.");
    }
    imported = true;

    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email,password,returnSecureToken: true })
      }
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.localId !== uid || !payload.idToken) {
      throw new Error("Firebase imported the test user but could not verify its original password. No real workspace accounts were imported.");
    }
  } finally {
    if (imported) await auth.deleteUser(uid).catch(error => {
      console.error("Temporary Firebase Scrypt test cleanup failed:", error.code || "unknown_error");
    });
  }
}

async function main() {
  const databaseUrl = requiredEnv("DATABASE_URL");
  const serviceAccountRaw = requiredEnv("FIREBASE_SERVICE_ACCOUNT_JSON");
  const serviceAccount = JSON.parse(serviceAccountRaw);
  if (serviceAccount.project_id !== PROJECT_ID) {
    throw new Error(`Service account project_id must be ${PROJECT_ID}.`);
  }

  const ownerLogin = requiredEnv("OWNER_LOGIN_ID");
  const ownerEmail = requiredEnv("OWNER_EMAIL").toLowerCase();
  const ownerDisplayName = String(process.env.OWNER_DISPLAY_NAME || "Shakil").trim();
  const ownerSalt = requiredEnv("OWNER_PASSWORD_SALT");
  const ownerHash = requiredEnv("OWNER_PASSWORD_HASH");
  if (!/^[a-f0-9]{64}$/i.test(ownerSalt) || !/^[a-f0-9]{128}$/i.test(ownerHash)) {
    throw new Error("The existing owner password hash or salt is not in the expected format.");
  }

  const firebaseApp = initializeApp({
    credential: cert(serviceAccount),
    projectId: PROJECT_ID
  }, "xvstask-user-migration");
  const auth = getAuth(firebaseApp);
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("neon.tech") ? { rejectUnauthorized: false } : undefined,
    max: 2,
    connectionTimeoutMillis: 10000
  });

  try {
    const constraint = await pool.query(
      "SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.users'::regclass AND conname='users_role_check'"
    );
    if (!String(constraint.rows[0]?.definition || "").includes("owner")) {
      throw new Error("Apply db/migrations/20261130_firebase_auth.sql before running this migration.");
    }

    const membersResult = await pool.query(
      "SELECT id,username,display_name,email,password_salt,password_hash,active FROM public.users WHERE role='member' ORDER BY created_at"
    );
    const existingOwnerResult = await pool.query(
      "SELECT id,username,display_name,email,password_salt,password_hash,active,role FROM public.users WHERE lower(username)=lower($1) OR lower(email)=lower($2) LIMIT 1",
      [ownerLogin, ownerEmail]
    );
    const existingOwner = existingOwnerResult.rows[0] || null;
    if (existingOwner && existingOwner.role !== "owner") {
      throw new Error("The owner login/email already belongs to a non-owner database account. Resolve that identity conflict before migration.");
    }
    if (existingOwner && existingOwner.email?.toLowerCase() !== ownerEmail) {
      throw new Error("The existing owner database row has a different email address. No account was changed.");
    }

    const ownerRecord = existingOwner || {
      id: stableOwnerUid(ownerEmail),
      username: ownerLogin,
      display_name: ownerDisplayName,
      email: ownerEmail,
      password_salt: ownerSalt,
      password_hash: ownerHash,
      active: true,
      role: "owner"
    };

    const rows = [...membersResult.rows, ownerRecord];
    const emails = new Set();
    const uids = new Set();
    for (const user of rows) {
      if (!user.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) {
        throw new Error(`User ${user.username} has no valid email address. No account was changed.`);
      }
      if (emails.has(user.email.toLowerCase()) || uids.has(user.id)) {
        throw new Error("Duplicate user email or UID detected in PostgreSQL. No account was changed.");
      }
      emails.add(user.email.toLowerCase());
      uids.add(user.id);
      if (!/^[a-f0-9]{64}$/i.test(user.password_salt) || !/^[a-f0-9]{128}$/i.test(user.password_hash)) {
        throw new Error(`Password hash data for ${user.username} is not compatible with the known XVSTASK scrypt format.`);
      }
    }

    const missing = [];
    const alreadyPresentUsers = [];
    let alreadyPresent = 0;
    for (const user of rows) {
      const existing = await findAuthUser(auth, user.id, user.email);
      if (existing) {
        alreadyPresent += 1;
        alreadyPresentUsers.push(user);
        continue;
      }
      missing.push({
        uid: user.id,
        email: user.email,
        displayName: user.display_name,
        emailVerified: false,
        disabled: user.active === false,
        passwordHash: Buffer.from(user.password_hash, "hex"),
        passwordSalt: Buffer.from(user.password_salt, "hex")
      });
    }

    if (!APPLY) {
      console.log(JSON.stringify({
        projectId: PROJECT_ID,
        totalWorkspaceAccounts: rows.length,
        accountsNeedingImport: missing.length,
        alreadyPresent: alreadyPresent,
        ownerDatabaseProfile: existingOwner ? "already present" : "would be created",
        mode: "dry-run",
        note: "No Firebase accounts or PostgreSQL rows were changed. Use --apply with CONFIRM_FIREBASE_AUTH_MIGRATION=XVSTASK only after reviewing this plan."
      }, null, 2));
      return;
    }

    for (const user of alreadyPresentUsers) {
      await auth.updateUser(user.id, {
        displayName: user.display_name,
        disabled: user.active === false
      });
    }

    if (APPLY) {
      try {
        await ensureAuthorizedDomains(serviceAccount);
      } catch(error) {
        // Domain configuration is helpful for Google popup sign-in, but must not
        // block the already-safe account import or the legacy login fallback.
        console.error("Firebase authorized-domain check could not complete:",error.message);
      }
      await verifyStandardScryptImport(auth);
      console.log("Firebase STANDARD_SCRYPT compatibility test passed.");
    }

    if (missing.length) {
      const imported = await auth.importUsers(missing, { hash: STANDARD_SCRYPT });
      if (imported.failureCount) {
        const failures = imported.errors.map(error => {
          const failedUser = missing[error.index];
          return `${failedUser?.email || "unknown"}: ${error.error?.message || error.error?.code || "import failed"}`;
        });
        throw new Error(`Firebase imported ${imported.successCount} of ${missing.length} new accounts. Re-run is safe after reviewing: ${failures.join("; ")}`);
      }
    }

    if (!existingOwner) {
      await pool.query(
        `INSERT INTO public.users
          (id,username,display_name,email,password_salt,password_hash,role,active,token_version)
         VALUES ($1,$2,$3,$4,$5,$6,'owner',true,1)
         ON CONFLICT (id) DO NOTHING`,
        [ownerRecord.id, ownerLogin, ownerDisplayName, ownerEmail, ownerSalt, ownerHash]
      );
    }

    for (const user of rows) {
      const verified = await auth.getUser(user.id);
      if (verified.email?.toLowerCase() !== user.email.toLowerCase()) {
        throw new Error(`Post-import identity check failed for ${user.username}.`);
      }
    }

    console.log(JSON.stringify({
      projectId: PROJECT_ID,
      importedNewAccounts: missing.length,
      alreadyPresent: alreadyPresent,
      totalWorkspaceAccounts: rows.length,
      ownerDatabaseProfile: existingOwner ? "already present" : "created",
      result: "verified"
    }, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  // Do not log credentials, password hashes, salts, or service-account fields.
  console.error("Firebase user migration failed:", error.message);
  process.exitCode = 1;
});
