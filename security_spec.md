# Security Specification — Gestão Pessoal (Firebase Firestore v2)

## Access Control & Role Matrix

| Collection Path | Unauthenticated | Regular User (Active) | Admin (Active, in `/appAdmins/{uid}`) |
| :--- | :--- | :--- | :--- |
| `/appMeta/setup` | `get` only (non-PII branding + `initialized` flag) | `get` only (or atomic first-run `create` if not initialized) | `get`, `create` (bootstrap), `update` |
| `/appSettings/global` | None | `get` only | `get`, `create`, `update` |
| `/appAdmins/{userId}` | None | `get` own doc only (or atomic first-run `create` when `/appMeta/setup` does not exist) | `get`, `list`, `create`, `delete` (except self) |
| `/accounts/{userId}` | None | `get` own doc, `update` own profile/plan settings only (cannot change `role`, `isActive`, `username`, `ownerId`) | `get`, `list`, `create`, `update` (`displayName`, `role`, `isActive`), `delete` (except self) |
| `/accounts/{userId}/obligations/{id}` | None | Full CRUD on own subcollection only (`isOwner(userId)` + `isActiveAccount(userId)`) | Own subcollection only (strict tenant privacy) |
| `/accounts/{userId}/payments/{id}` | None | `get`, `list`, `create` (parent obligation must exist or `existsAfter`), `delete` on own subcollection; immutable (`update: false`) | Own subcollection only |
| `/accounts/{userId}/vehicles/{id}` | None | Full CRUD on own subcollection only | Own subcollection only |
| `/accounts/{userId}/vehicleExpenses/{id}` | None | Full CRUD on own subcollection only (parent vehicle must exist or `existsAfter`) | Own subcollection only |

## Security Guarantees
- Default-deny catch-all rule (`match /{document=**} { allow read, write: if false; }`).
- Zero email-based RBAC (no `request.auth.token.email` trusted anywhere); all admin checks strictly verify `exists(/databases/$(database)/documents/appAdmins/$(request.auth.uid))`.
- Atomic one-time first-admin bootstrap locked forever once `/appMeta/setup` is created.
- Strict schema validation (`hasAll`, `hasOnly`), string length bounds, numeric bounds, date format regex, server timestamp enforcement (`request.time`), and `affectedKeys().hasOnly(...)` on every update.
