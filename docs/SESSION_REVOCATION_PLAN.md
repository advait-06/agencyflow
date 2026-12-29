# Server-side session revocation (delivered in phase 7)

Status: implemented. Sessions are stored in `auth_sessions`; logout, revoke-all, password change, account disable and expiry all revoke them. See `docs/AUTHENTICATION.md`.

The original plan is kept below for reference.

---

# Server-side session revocation: production plan

Status: planned, not yet built. Phase 3 keeps stateless signed tokens that expire
after `SESSION_TTL_HOURS`. Logout only discards the token on the client.

## Why revocation is needed before production

- A stolen token stays valid until it expires (up to 12 hours by default).
- Changing the admin password does not end sessions that are already open.
- An admin cannot end a session they suspect is compromised.

## Design

1. **Session table.** Add `admin_sessions`:
   - `id` (UUID, primary key, also the `sid` claim in the token)
   - `issued_at`, `expires_at`, `last_seen_at`
   - `revoked_at` (NULL while active)
   - `user_agent`, `ip_address` (for the admin's "active sessions" list)

2. **Token contents.** Keep HMAC signing. Put only the session ID and expiry in the
   token. Verifying a token then means checking the signature, checking the expiry,
   and confirming `revoked_at IS NULL` in the table.

3. **Endpoints to add.**
   - `POST /api/admin/logout`: revoke the current session.
   - `POST /api/admin/sessions/revoke-all`: revoke every session, including the
     current one (use after a suspected compromise).
   - `GET /api/admin/sessions`: list active sessions for review.

4. **Password change.** Changing `ADMIN_PASSWORD_HASH` (or a `password_version`
   setting) revokes every session older than the change.

5. **Cleanup.** A scheduled job deletes sessions that expired more than 30 days ago.

6. **Throttling.** Move the login throttle from process memory to a shared store
   (PostgreSQL table or Redis) so it holds across several API instances.

7. **Secrets.** Store `SESSION_SECRET` and `POSTGRES_PASSWORD` in the hosting
   platform's secret manager rather than a `.env` file on the server. Rotating
   `SESSION_SECRET` then invalidates all tokens.

## Rollout

- Migration `0003_admin_sessions`.
- Tests: logout invalidates a token immediately; revoke-all invalidates every token;
  a password change invalidates older sessions; expired and revoked sessions are rejected.
- Until this is built, treat the admin password as the main control and rotate
  `SESSION_SECRET` if a token may have leaked.
