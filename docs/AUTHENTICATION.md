# Authentication architecture

AgencyFlow has two separate sign-in systems. They share the database and the API server, but
never share a session, a cookie, or a route.

| | Administrators | Customers |
|---|---|---|
| Who | Store staff | Retail shops |
| Sign-in | Email and password | Mobile number and password |
| Table for the account | `admin_users` | `customer_accounts` (linked to `customers`) |
| Session cookie | `agencyflow_admin` (`SameSite=Strict`) | `agencyflow_customer` (`SameSite=Lax`) |
| Session lifetime | `ADMIN_SESSION_HOURS` (default 12) | `CUSTOMER_SESSION_DAYS` (default 30) |
| Roles | `super_admin`, `admin` | Customer only |

## Passwords

- New passwords are hashed with **Argon2id** (argon2-cffi, library defaults).
- Existing bcrypt hashes from the earlier single-password setup are accepted once and
  rehashed to Argon2id on the next successful sign-in.
- Policy: 12 to 128 characters, not all one character, not a common password.
- Responses never contain a password, a hash, a session token, or a CSRF value.
- For an unknown account, the server runs a hash check anyway, so response time does not reveal
  whether an email or mobile number exists.

## Sessions

1. **Sign-in** checks the password, then creates a session row. The row stores only the SHA-256
   hash of a random 256-bit token, plus a random CSRF token. The token is sent to the browser as an
   HTTP-only cookie. The CSRF token is returned in the JSON response.
2. **Each request** looks up the cookie's hash. The session must be unrevoked and unexpired, and the
   account must be active. A disabled account loses access on its next request.
3. **State changes** (anything other than GET) must send the CSRF token in the `X-CSRF-Token` header.
   A missing or wrong token gets HTTP 403.
4. **Logout** revokes the session on the server and clears the cookie. A copied cookie stops working
   at once.
5. **Revoke everywhere**: an administrator can end all their sessions. Changing a password ends every
   other session. A super admin can end any administrator's sessions, or disable the account.
6. **Expiry**: a session ends at its expiry time, whatever its activity.
7. **Cleanup**: `POST /api/admin/database/purge-expired-sessions` (super admin) removes session
   records that ended more than 30 days ago. Active sessions are never removed.

The browser never stores a credential. The dashboard asks `GET /api/admin/session` on load to learn
whether the cookie is still valid. The CSRF value is held in memory only, and a page reload asks the
server again.

## Lockout and throttling

- **Per account:** five wrong passwords lock the account for 15 minutes (HTTP 423). A correct password
  during the lock is also refused. The lock ends by itself, and a successful sign-in clears the counter.
- **Per connection:** repeated failed sign-ins from one address are throttled (HTTP 429) for 15 minutes.
  This is held in process memory, so it resets on restart and is not shared between servers.
- **Registration:** at most 20 new customer registrations per connection per hour.
- **Order submission:** at most 60 per connection per 10 minutes.

## Roles

| Area | Super admin | Admin |
|---|---|---|
| Catalogue, orders, customers, reports | Yes | Yes |
| Administrator accounts | Yes | No (403) |
| Database status and maintenance | Yes | No (403) |
| Own password and sessions | Yes | Yes |

Rules that protect the business:
- Nobody can change their own role or disable their own account.
- At least one active super admin must always remain.
- Disabling an administrator or changing their role ends their sessions.

Every route enforces these rules on the server. Hiding a menu item in the browser is a convenience,
not the protection.

## Customers

- Registration links to the customer row for the same normalised mobile number, so guests who have
  already ordered keep their history. A second account for the same number is refused.
- Mobile numbers are normalised (+91, 0 prefix, spaces and hyphens are removed) before they are stored or compared.
- Email, when given, is unique and case-insensitive.
- A disabled account cannot sign in, and its sessions end at once. The correct password gets a clear
  "disabled" message (HTTP 403). A wrong password still gets the generic message.
- Ownership: every customer route works only on the signed-in customer's own records. An order that
  belongs to someone else is reported as not found (HTTP 404), so its existence is not revealed.
- A signed-in customer can only place an order for their own registered mobile number.
- Customers can never reach administrator routes, and an administrator session cannot open customer routes.

## Password reset

Not available. No SMS, WhatsApp or e-mail provider is configured, so the server reports
`password_reset_available: false`. The sign-in page tells customers to contact the store. A reset
flow will be added only together with a real delivery channel.

## Browser protections

- Cookies are `HttpOnly`. Scripts cannot read them.
- `Secure` is set when `COOKIE_SECURE=true`. This must be true in production (HTTPS).
- `SameSite` is `Strict` for administrators and `Lax` for customers.
- CSRF tokens are checked on every state change.
- Every response carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a strict
  Content-Security-Policy for JSON, `Referrer-Policy`, `Permissions-Policy`, and cross-origin isolation
  headers. `Strict-Transport-Security` is sent when cookies are Secure.
- CORS allows only the origins in `CORS_ORIGINS`. Wildcards are rejected at start-up.

## Known limitations

- Login throttles are in process memory. Run one API process, or move the counters to a shared store.
- The CSRF token is held in browser memory. It is lost on a full page reload, which then asks the
  server for the current session.
- There is no multi-factor authentication for administrators yet.
