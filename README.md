# Tenantly

A multi-tenant SaaS platform. Organizations register, manage their own team and tasks, and subscribe to paid plans through Razorpay Test Mode. A Master Admin runs the platform from a separate console.

| | |
|---|---|
| Live app | _add your deployment URL_ |
| Stack | Next.js 16, Node.js, TypeScript, PostgreSQL, Prisma, Tailwind CSS |
| Screenshots | Phone, tablet and desktop, in [docs/screenshots](docs/screenshots) |
| Walkthrough video | _add your video URL_ |
| More docs | [Database](docs/ERD.md) · [API](docs/API.md) · [Tests](docs/TEST-EVIDENCE.md) · [Walkthrough](docs/WALKTHROUGH.md) |

## Demo accounts

`npm run db:seed` creates the default plans. For the local demo organizations and accounts below, set `SEED_DEMO_DATA=true` and a `SEED_PASSWORD` in `.env` before running it. To create a Master Admin, set both `MASTER_ADMIN_EMAIL` and `MASTER_ADMIN_PASSWORD`. The seed preserves passwords on repeat runs.

| Role | Organization | Email |
|---|---|---|
| Organization Admin | Acme Studio (Pro) | `admin@acme.example.com` |
| Manager | Acme Studio | `manager@acme.example.com` |
| Team Member | Acme Studio | `member@acme.example.com` |
| Organization Admin | Globex Logistics (Free) | `admin@globex.example.com` |
| Team Member | Globex Logistics | `member@globex.example.com` |

## Run it locally

You need Node.js 22 or newer and Docker.

```bash
npm install
cp .env.example .env         # then add your Razorpay test keys
docker compose up -d         # PostgreSQL, plus a mail catcher at http://localhost:8025
npm run db:deploy            # apply migrations
npm run db:seed              # default plans and any explicitly configured accounts
npm run dev                  # http://localhost:3000
```

Everything except checkout works without Razorpay keys.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Develop, compile, serve |
| `npm test` | Run the automated tests (needs the Docker database) |
| `npm run typecheck` | Check types |
| `npm run lint` / `format` | Check, or fix, code style and layer rules |
| `npm run db:migrate` | Create a migration after editing the schema |
| `npm run db:deploy` | Apply migrations |
| `npm run db:seed` | Add default plans, configured Master Admin and opt-in demo data |

### Razorpay Test Mode

1. In the Razorpay Dashboard, switch to Test Mode and create an API key. Put it in `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Live keys are refused at runtime.
2. Under Webhooks, add `https://<your-app>/api/webhooks/razorpay` with the events `payment.captured`, `payment.failed` and `order.paid`. Put its secret in `RAZORPAY_WEBHOOK_SECRET`. For local webhooks, expose port 3000 through a tunnel.

## Architecture

One Next.js app serves both the pages and the API. A separate Node.js service would add a second deployment, CORS and token passing, and nothing here needs it.

```
src/app/(auth) (workspace) admin    Pages. Server components read data; client components handle forms.
src/app/api                         Route handlers: one or two lines each, no business rules
src/lib                             Shared by browser and server: validation schemas, permission rules
src/server/http.ts                  Route wrappers: errors, CSRF, authentication
src/server/session.ts               Sessions, and the trusted tenant context
src/server/services                 Business rules and all database access
src/proxy.ts                        Content-Security-Policy only, never authorization
prisma                              Schema, migrations, seed
tests                               The 12 required scenarios and more
```

A request flows one way: **route wrapper → tenant context → service → PostgreSQL**. Pages call the same services with the same context, so they follow the same rules. ESLint fails if a page or a component imports the database.

A Git hook runs lint and type checks before each commit. [CI](.github/workflows/ci.yml) also runs the tests and the build, and looks for leaked secrets.

### Tenant isolation

`orgContext()` in [src/server/session.ts](src/server/session.ts) runs on every request. It finds the session, then reads the organization and role **from the database**. Services filter by that organization id. No code reads an organization id from a URL, body or header. Another tenant's record id gives `404`, the same as one that doesn't exist.

The database adds a second layer: a composite foreign key makes it impossible to assign a task to a member of another organization.

### Roles

All rules live in one table, [src/lib/permissions.ts](src/lib/permissions.ts).

| | Organization Admin | Manager | Team Member |
|---|:-:|:-:|:-:|
| Dashboard, view plans | ✓ | ✓ | ✓ |
| See tasks and change their status | all | all | own only |
| Create, assign, delete tasks | ✓ | ✓ | |
| View team | ✓ | ✓ | |
| Invite, edit, deactivate, remove members; change roles | ✓ | | |
| Activity log (Pro and up), CSV export (Business) | ✓ | ✓ | |
| Organization profile | ✓ | | |
| View subscription and billing history | ✓ | ✓ | ✓ |
| Change the plan and pay | ✓ | | |

The Master Admin flag is a database column that no API writes. Only the seed script sets it. Nobody can be made an Organization Admin either: an admin assigns only Manager or Team Member.

### Payments

1. The server creates the Razorpay order, priced from its own plan row.
2. The browser opens Razorpay Checkout with that order.
3. The server checks the signature (HMAC-SHA256, constant-time), then asks Razorpay's API for the payment and compares its status, amount and currency with the order.
4. One database transaction records the payment and applies the plan if the change is eligible. Paid changes that need attention stay available in Billing with an action to apply the plan.

The webhook reaches the same step 4, so closing the tab doesn't interrupt settlement. An organization lock and a paid-status check make settlement idempotent, and duplicate webhook bodies are tracked by their signed contents.

## Business rules

**Plan changes.** Moving to a higher tier, or from a free or expired plan, starts immediately at full price; unused time is not refunded. Downgrades, renewals and cycle switches start when the current period ends. Paid time already queued is moved back, never lost. There is no automatic renewal: each period is a one-time payment.

**Seats.** Active members plus pending invitations count. Deactivating a member frees a seat. New seats must fit the current plan, scheduled changes and any checkout opened in the last 30 minutes. Closing the checkout releases its reservation. If an order is paid later and the new plan is too small, the payment is recorded and the plan change can be applied from Billing once the team fits.

**Expired subscription.** The workspace becomes read-only. Billing, profile and removing members still work.

**Suspended organization.** Every API returns `403 SUSPENDED` and every page leads to a notice. Data is kept, and payments already in progress are still recorded.

**Deactivated plan.** It can't be chosen any more; current subscribers keep it until their period ends.

**Accounts.** A person belongs to one organization at a time. The schema supports more; the app does not offer switching yet.

## Security

- Passwords: Argon2id at OWASP cost, at least 10 characters. A hash made with older settings is replaced at the next login. Sessions, reset links and invitations are random tokens stored only as hashes; a reset link lasts 15 minutes.
- Sessions live in the database, in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie. Deactivating someone ends their session at once.
- Writes need a header that another site can't send, as well as a matching origin. Sign-in endpoints, invitations and orders are rate limited.
- Requests with fields the API doesn't expect are refused, so nobody can slip in a role, a price or an organization id.
- A Content-Security-Policy with a fresh nonce for every page allows scripts from this app and Razorpay only.
- Password hashes are excluded from every query by default. Errors never include stack traces.
- Password reset requires SMTP. Local password-reset emails are available in Mailpit when using the example configuration.

## Why these libraries

| Library | Reason |
|---|---|
| Prisma | Typed queries, and migrations that can include raw SQL for rules such as "no overlapping subscriptions" |
| Zod | One validation schema for both the form and the API |
| Nodemailer | Email through any SMTP provider |
| Vitest | Runs the real route handlers against a real database |
| Argon2 | The password hash OWASP recommends; Node 22 has none built in |
| Tailwind CSS | Consistent styling without a component library |
| Instrument Sans, Lucide | Typeface (Google Fonts) and the icon outlines copied into `src/components/icons.tsx` |

Sessions and the Razorpay calls use Node.js built-ins. They are short, and keeping them visible makes them easy to review.

## Decisions

- **Sessions are rows in the database, not JWTs.** Removing or suspending someone takes effect on their next request. They last seven days from login and are not extended.
- **Rate limits live in PostgreSQL,** so they hold across serverless instances without adding Redis. Login limits apply by IP and by account. Expired counters are pruned during request traffic.
- **An expired organization becomes read-only** instead of moving to Free, because its team may be larger than Free allows.
- **No proration.** Each payment buys one full period.

## Deploy (Vercel + Neon)

1. Import the repository in Vercel and connect Neon PostgreSQL from the Vercel Marketplace. Set `DATABASE_URL` to the pooled connection and `DATABASE_URL_UNPOOLED` to the direct connection. Use a separate Neon branch for Preview deployments.
2. Set `APP_URL` to the public HTTPS address. Configure the three `RAZORPAY_*` variables for test checkout and webhook delivery. Set `SMTP_URL` and `MAIL_FROM` to enable password reset and invitation delivery by email.
3. Deploy. `vercel.json` runs `npm run vercel-build`, which generates the Prisma client, applies migrations and builds the app.
4. For a fresh database, run `npm run db:seed` against Neon with `SEED_DEMO_DATA=false`. Supply `MASTER_ADMIN_EMAIL` and `MASTER_ADMIN_PASSWORD` when provisioning a platform admin. Keep credentials in private environment settings.
5. Verify the public `/login` page and a signed-in workspace backed by Neon. An unauthenticated request to `/api/organization` should return 401. For an existing local instance, keep the PostgreSQL volume until the cloud cutover has been verified.

Rotate any credentials created with an earlier demo default. Organization admins can share the invitation link shown in the app when SMTP is unconfigured.

Public production deployments require an HTTPS `APP_URL`. On Vercel, rate limiting uses Vercel's forwarded client IP. For self-hosting, set `TRUSTED_CLIENT_IP_HEADER` only when your ingress replaces that header with a single verified client IP and clients cannot reach the app directly. Without a trusted IP, requests share the fallback IP limit.
