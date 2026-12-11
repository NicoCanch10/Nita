# Security Specification for NITA Cloud Firestore

## 1. Data Invariants
1. **User Isolation (Zero-Trust)**: Every user document and nested sub-resource exists exclusively under `/users/{userId}`. A document can only be read, created, or updated if `request.auth != null`, `request.auth.uid == userId`, and the caller is non-anonymous (`sign_in_provider != 'anonymous'`).
2. **Global Default-Deny Lockdown**: Unlisted collections (including any historical paths like `/accounts/*`, `/accountSecrets/*`, `/userSecurity/*`, `/authRateLimits/*`) are unconditionally blocked by the top-level `match /{document=**} { allow read, write: if false; }` rule.
3. **Native Firebase Auth Identity**: Both Google accounts and username/password accounts operate on native Firebase Authentication sessions (`GoogleAuthProvider` / `EmailAuthProvider`), eliminating custom-token claim branches in rules.
4. **Identity Integrity & Field Immutability**: No user can impersonate another user. `uid` (on `/users/{userId}`) and `userId`/`monthKey` (on subcollections), plus `createdAt` if present, are immutable after creation. Every `create` and `update` enforces strict `hasAll`, `hasOnly`, and `diff(resource.data).affectedKeys().hasOnly(...)` allowlists.
5. **No Unauthenticated Access**: Unauthenticated requests (`request.auth == null`) are unconditionally denied for all user reads, lists, writes, and deletes (only `/test/connection` allows single-doc `get`).
6. **No Cross-User Access**: User A cannot read, list, create, update, or delete any data belonging to User B, across Google and Email/Password accounts alike.
7. **No Blind Top-Level Scraping & No Destructive Deletes**: Root collection listing on `/users`, wildcard collection-group queries, and client document deletion (`delete: if false`) are denied.
8. **Path & Schema Hardening**: Path variables (`{userId}`, `{monthKey}`, `docId in ['global', 'extraIncomes']`) and nested arrays (`categories`, `fixedExpenses`, `variableExpenses`, `extraIncomes`) are validated unconditionally across all four lists (even when categories are loaded) for safe IDs, coherent `YYYY-MM` year/month values, strict ISO `YYYY-MM-DD` expense dates, valid Latin-America/Euro/USD 23-currency codes, numeric-only `jarAdjustments` values for allowed jar keys (`1..5`, `101..105`), and strict ISO-8601 timestamps on `createdAt`/`updatedAt`/`lastJarAdjustmentLog.date`.

---

## 2. Adversarial Payloads (Dirty Dozen + Isolation Checks)

### Payload 1: Unauthenticated Read Attempt
- Operation: `GET /users/user_123`
- Auth: `null` (Unauthenticated)
- Expected: PERMISSION_DENIED

### Payload 2: Cross-User Profile Read
- Operation: `GET /users/victim_user`
- Auth: `request.auth.uid = "attacker_user"`
- Expected: PERMISSION_DENIED

### Payload 3: Cross-User Profile Write / Takeover
- Operation: `SET /users/victim_user`
- Auth: `request.auth.uid = "attacker_user"`
- Payload: `{"uid": "victim_user", "email": "attacker@hack.com"}`
- Expected: PERMISSION_DENIED

### Payload 4: Identity Spoofing Inside User Document
- Operation: `CREATE /users/attacker_user`
- Auth: `request.auth.uid = "attacker_user"`
- Payload: `{"uid": "victim_user", "email": "spoof@hack.com"}`
- Expected: PERMISSION_DENIED

### Payload 5: Unauthenticated Month Creation
- Operation: `CREATE /users/user_123/months/2026-10`
- Auth: `null`
- Expected: PERMISSION_DENIED

### Payload 6: Cross-User Month Manipulation
- Operation: `SET /users/victim_user/months/2026-10`
- Auth: `request.auth.uid = "attacker_user"`
- Expected: PERMISSION_DENIED

### Payload 7: Cross-User or Owner Deletion
- Operation: `DELETE /users/victim_user/months/2026-10` or `/users/user_123/months/2026-10`
- Auth: any user
- Expected: PERMISSION_DENIED

### Payload 8: Path Injection / ID Poisoning
- Operation: `GET /users/attacker_user/months/..%2F..%2Fvictim`
- Auth: `request.auth.uid = "attacker_user"`
- Expected: PERMISSION_DENIED

### Payload 9: Oversized ID / Invalid `monthKey`
- Operation: `CREATE /users/attacker_user/months/` + 2000 'A' characters
- Auth: `request.auth.uid = "attacker_user"`
- Expected: PERMISSION_DENIED

### Payload 10: Cross-User Global Categories Read
- Operation: `GET /users/victim_user/categories/global`
- Auth: `request.auth.uid = "attacker_user"`
- Expected: PERMISSION_DENIED

### Payload 11: Non-Global Categories Document Creation
- Operation: `SET /users/user_123/categories/spam_doc_id`
- Auth: `request.auth.uid = "user_123"`
- Expected: PERMISSION_DENIED

### Payload 12: Global Catch-All Scraping / `/users` Listing
- Operation: `LIST /{document=**}` or `LIST /users`
- Auth: `request.auth.uid = "attacker_user"`
- Expected: PERMISSION_DENIED

### Payload 13: Client Access to Unlisted / Historical Collections (Default Deny)
- Operation: `GET / LIST / SET` on `/accounts/*`, `/accountSecrets/*`, `/userSecurity/*`, `/authRateLimits/*`
- Auth: unauthenticated or authenticated user
- Expected: PERMISSION_DENIED

### Payload 14: Anonymous Auth Rejection
- Operation: `SET /users/anon_1`
- Auth: `firebase.sign_in_provider = "anonymous"`
- Expected: PERMISSION_DENIED

### Payload 15: Immutable `createdAt` or `monthKey` Tampering on Update
- Operation: `UPDATE /users/user_123` changing `createdAt`
- Auth: `request.auth.uid = "user_123"`
- Expected: PERMISSION_DENIED

### Payload 16: Malformed Posterior List Elements With Populated Categories
- Operation: `CREATE /users/user_123/months/2026-12` with 12 valid `categories` and negative/invalid item at index `1`, `5`, `10`, or tail in `fixedExpenses`, `variableExpenses`, or `extraIncomes`
- Auth: `request.auth.uid = "user_123"`
- Expected: PERMISSION_DENIED

### Payload 17: Non-Numeric Values or Unknown Keys in `jarAdjustments`
- Operation: `CREATE /users/user_123/months/2026-12` with `jarAdjustments: {"1": "hack"}` or `{"999": 100}`
- Auth: `request.auth.uid = "user_123"`
- Expected: PERMISSION_DENIED

### Payload 18: Arbitrary Non-ISO Strings in Timestamps
- Operation: `SET` on `/users/user_123`, `/users/user_123/categories/global`, or `/users/user_123/months/2026-12` with `updatedAt: "not-a-valid-iso-timestamp"`
- Auth: `request.auth.uid = "user_123"`
- Expected: PERMISSION_DENIED
