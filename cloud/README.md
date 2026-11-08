# PROFIN cloud

The service behind cloud projects in PROFIN Studio: accounts with e-mail sign-in links, companies with roles, projects with every saved version kept and conflict detection, and assets (imported 3D models, plan drawings, swatch photos). The studio's client is `profin-studio/js/cloud/`.

## Run it locally

```bash
cd cloud && npm run dev
```

This starts the server on http://localhost:5190 with SQLite in `cloud/data/` and development sign-in links: the link comes back in the response and the studio shows an **Open the sign-in link** button instead of sending an e-mail. A studio running on `localhost` finds this server by itself. File ▸ **Sign in to the cloud…** also has a field for another server address.

```bash
cd cloud && npm test
```

The API tests (Node's test runner, an in-memory database) cover sign-in, projects and versions, conflicts, roles and assets. The studio's walkthrough test `tools/walkthrough/tests/10-cloud.mjs` drives the whole flow in the browser against a real server.

Needs Node 22.5 or newer (`node:sqlite`); no packages for development.

## Settings

| Variable | Meaning |
|---|---|
| `PORT` | Port (default 5190) |
| `DATA_DIR` | SQLite file and asset files (default `cloud/data`) |
| `DATABASE_URL` | `postgres://…` uses PostgreSQL instead of SQLite (install the driver: `npm install pg`) |
| `APP_URL` | The studio's address, used in sign-in links (default `http://localhost:5178/`) |
| `DEV_LINKS=1` | Return sign-in links instead of e-mailing them. **Development only.** |
| `MAIL_WEBHOOK` | URL that gets `{ to, subject, text, link }` as JSON for each sign-in e-mail (connect your mail provider here) |
| `STRIPE_SECRET_KEY` | Client-portal deposits through Stripe Checkout (use a test key `sk_test_…` first) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the Stripe webhook pointing at `/api/stripe/webhook`; marks deposits paid |
| `PAYMENTS_DEV=1` | Deposits are marked paid without any payment. **Development only.** |
| `DATA_KEY` | 32-byte key (64 hex characters or base64) that encrypts project versions and stored files (AES-256-GCM). Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and keep it safe: data saved with it cannot be read without it. Unset = no encryption |
| `URL_KEY` | Key for signed download links (default: a random key per start, so links stop working after a restart) |
| `QUIZ_KEY` | Key for certification tickets (default: random per start) |
| `ALLOWED_ORIGINS` | Comma-separated origins allowed to call the API (default `*`; sessions are bearer tokens, not cookies) |

## How it works

- **Sign-in**: `POST /api/auth/request` stores the SHA-256 of a random token (15 minutes, one use) and e-mails a link to `APP_URL#cloud-login=<token>`; the studio sends the token to `POST /api/auth/verify` and gets a 30-day session token. A first sign-in creates the user and a company of their own, where they are the owner.
- **Roles** per company: `owner` (adds members), `designer` (creates and saves projects), `viewer` (reads). Outsiders get 404, so project ids reveal nothing.
- **Projects** keep every saved version (`project_versions`). A save names the version it builds on (`baseVersion`); if someone saved in between, the answer is `409` with the newer version, and the studio lets the user load theirs, keep theirs as a copy, or overwrite.
- **Phone scans**: `POST /api/scans` opens a 15-minute slot; the phone page (`profin-studio/scan.html`) sends one photo to `PUT /api/scans/:id?key=…` without an account; the studio polls `GET /api/scans/:id`.
- **Client portals**: a public page per project (`/api/portals`); the client's choices, approval (name, signature PNG, time, total computed by the server) and deposit are stored with the portal, and every step goes to the project timeline (`events`, `GET /api/projects/:id/timeline`).
- **Live editing**: `/api/live` is a WebSocket with no dependency (RFC 6455 framing in `server.mjs`). The first message carries the session and the project. Ops are numbered per project room and relayed, presence is relayed, and a newcomer gets the current state from someone already in the room. Rooms live in the process, so run one instance (or add a pub/sub). Comments: `/api/projects/:id/comments`, `PUT /api/comments/:id`.
- **Render farm**: `render_jobs` holds the queue; the project JSON is kept in the file store. Workers authenticate with `WORKER_TOKEN` (sent as a Bearer token, compared in constant time). They claim jobs, report progress (which returns a cancel flag), upload PNGs and finish with done or an error. `renderPrice()` holds the tiers. Run workers with `npm run worker` (`API`, `WORKER_TOKEN`, `STUDIO_URL`, optional `BROWSER_PATH`) on machines with a GPU.
- **Marketplace**: `market_items` (each version's data in the file store, thumbnail), `market_owned` (installs and purchases), `market_reviews` (one per user, from companies that installed it; publishers don't review their own items). Paid items use Stripe Checkout (`client_reference_id` `market:<item>:<company>`, marked owned by the webhook) or, with `PAYMENTS_DEV`, are owned at once.
- **Assistant**: `POST /api/assistant` calls Claude through `@anthropic-ai/sdk` (an optional dependency; credentials from the environment) with structured outputs. It returns a plan of typed actions in a fixed schema that the studio validates, shows and runs after approval. `createServer({ assistant })` replaces the model call (tests). Without the SDK or credentials it answers 501.
- **Telemetry**: `POST /api/telemetry` (no account) stores opt-in events. Only the kinds command, tool, milestone, error and timing are kept, names are cleaned, the install id is hashed, and each install is limited to 2,000 events an hour. `GET /api/telemetry/summary?days=` needs `X-Admin-Token: TELEMETRY_ADMIN_TOKEN`.
- **Certification**: `GET /api/quiz` (signed in) returns a random set from `quiz.json` without the answers, with a signed ticket (`QUIZ_KEY`). `POST /api/quiz/grade` grades that set and issues a certificate at the pass mark. `GET /api/certificates/:code` is public.
- **Security**: `DATA_KEY` seals `project_versions.data` (`enc1:` + base64) and file-store bytes (`PFE1` header) with AES-256-GCM. The additional data is `project/version` or `company/file`, so a sealed value cannot be moved to another record. Data written before the key was set stays readable. Render files come with HMAC-signed links (`?exp=&sig=`, one hour). `GET /health` reports whether encryption is on.
- **Audit log**: `audit` is a per-company hash chain: each row has the SHA-256 of the previous hash and its own fields. It records `quote.sent`, `quote.updated`, `quote.choice`, `quote.approved` (with the signature's SHA-256), `deposit.paid`, `order.sent` and `market.bought`. `GET /api/companies/:id/audit` (owners) returns the entries and whether the chain is intact.
- **GDPR**: `GET /api/me/export` returns everything held about the signed-in user. `DELETE /api/me` with `{ confirm: <e-mail> }` deletes the account. It answers 409 when the user owns a company that has members but no other owner. Companies with only that user are deleted with their data and files, and the user's name is replaced by "deleted user" elsewhere.
- **Production orders and stations**: `POST /api/projects/:id/orders` stores the parts sent to the shop floor with their routes. Station links (`/api/stations`, revocable) let a tablet list the open orders, look up a scanned barcode and mark parts done (`/api/station/:token/…`, no account). Progress per station is computed from `order_marks`; finishing a station goes to the timeline, and the public portal returns the stage.
- **Assets** are stored once per company (`PUT /api/assets/:id`) and fetched when a project is opened; the project JSON only refers to them.
- **Offline first** (in the studio): the browser's autosave stays the working copy; the cloud copy is updated 2.5 s after the last change, and changes made offline go out when the connection is back.

The API is listed at the top of `server.mjs`. The schema is `schema.sql` (portable between SQLite and PostgreSQL).

## Still to do before production

- **Hosting** and a database: any Node 22 host with PostgreSQL works. Asset bytes are files on disk (`db.mjs` → `fileStore`); swap in S3-compatible object storage for production.
- **E-mail delivery**: connect a provider through `MAIL_WEBHOOK` (or replace it with an SMTP client).
- **OAuth sign-in** (Google, Microsoft): not built yet. It needs a client id and secret from each provider. Add routes that exchange the provider's code for a verified e-mail and then create a session the same way `verify` does.
- **Keys**: set `DATA_KEY` (and `URL_KEY`, `QUIZ_KEY`) from a secret store. Rotating `DATA_KEY` means re-sealing stored data; that tool is not written yet.
- **Rate limiting** is only per e-mail address for sign-in links; put the API behind a proxy that limits per IP.
