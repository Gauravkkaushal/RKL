# API

JSON in, JSON out. Sign in first: the server sets an `HttpOnly` session cookie that the browser sends back automatically. Tenant endpoints never accept an organization id; it comes from the session.

Every `POST`, `PUT`, `PATCH` and `DELETE` needs the header `X-Requested-With: fetch`, except the webhook. Fields that aren't listed here are refused.

## Responses

A success is `{ "data": ... }`. A list also has `meta`, and takes `?page` and `?pageSize` (up to 50, normally 20):

```json
{ "data": [], "meta": { "page": 1, "pageSize": 20, "total": 0 } }
```

The team and plan lists are returned whole, because a plan limits how long they get.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Check the highlighted fields.", "fields": { "email": ["Enter a valid email address"] } } }
```

| Status | Meaning | Codes |
|---|---|---|
| 400 | Bad request | `VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_TOKEN`, `INVALID_SIGNATURE` (checkout) |
| 401 | Not signed in, wrong password, or a forged webhook | `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `INVALID_SIGNATURE` (webhook) |
| 402 | Needs a payment or a plan | `SUBSCRIPTION_INACTIVE`, `PAYMENT_REQUIRED` |
| 403 | Not allowed | `FORBIDDEN`, `NOT_A_MEMBER`, `SUSPENDED`, `ACCOUNT_INACTIVE`, `FEATURE_NOT_IN_PLAN`, `BAD_ORIGIN` |
| 404 | Doesn't exist, or belongs to another tenant | `NOT_FOUND` |
| 409 | Conflicts with the current state | `CONFLICT`, `PLAN_LIMIT_BLOCKED`, `PAYMENT_NOT_CAPTURED`, `AMOUNT_MISMATCH` |
| 422 | Well formed but not allowed | `INVALID_ASSIGNEE` |
| 429 | Too many attempts; `Retry-After` says how many seconds to wait | `RATE_LIMITED` |
| 502, 503 | Payment gateway failed, or isn't set up | `PAYMENT_GATEWAY_ERROR`, `PAYMENTS_UNAVAILABLE` |

## Public

| Method | Path | Body |
|---|---|---|
| POST | `/api/auth/register` | `name, email, password, organizationName, industry?, phone?` |
| POST | `/api/auth/login` | `email, password` |
| POST | `/api/auth/logout` | none |
| POST | `/api/auth/forgot-password` | `email` |
| POST | `/api/auth/reset-password` | `token, password` |
| POST | `/api/auth/accept-invite` | `token, password` |
| POST | `/api/webhooks/razorpay` | Sent by Razorpay, authenticated by signature |

## Organization

Roles: **A** Organization Admin, **M** Manager, **T** Team Member.

| Method | Path | Roles | Body |
|---|---|---|---|
| GET | `/api/organization` | A M T | Dashboard data |
| PATCH | `/api/organization` | A | `name, industry?, phone?, website?, address?` |
| GET | `/api/team` | A M | |
| POST | `/api/team/invitations` | A | `name, email, role` (`MANAGER` or `MEMBER`) |
| DELETE | `/api/team/invitations/:id` | A | |
| PATCH | `/api/team/:id` | A | Any of `name, role, status`; `role` is `MANAGER` or `MEMBER` |
| DELETE | `/api/team/:id` | A | |
| GET | `/api/tasks` | A M T | A Team Member gets only their own |
| POST | `/api/tasks` | A M | `title, assigneeId?` |
| PATCH | `/api/tasks/:id` | A M T | Any of `title, assigneeId, status` (a Team Member: `status` of their own) |
| DELETE | `/api/tasks/:id` | A M | |
| GET | `/api/activity` | A M | Needs a plan with the activity log |
| GET | `/api/activity/export` | A M | CSV; needs a plan with export |
| GET | `/api/plans` | A M T | Plans on offer |
| GET | `/api/subscription` | A M T | `data.current` and paginated `data.history`, with `meta` |
| POST | `/api/subscription` | A | `planId` of a **free** plan; a paid one returns 402 |
| DELETE | `/api/subscription/scheduled` | A | Undo a scheduled move to a free plan |
| GET | `/api/payments` | A M T | |
| POST | `/api/payments/orders` | A | `planId, billingCycle` (`MONTHLY` or `YEARLY`) |
| POST | `/api/payments/verify` | A | Razorpay Checkout's response |
| POST | `/api/payments/cancel` | A | `razorpay_order_id` |
| POST | `/api/payments/reconcile` | A | `razorpay_order_id` of an already-paid plan change waiting to be applied |

## Master Admin

Everything under `/api/admin` needs the Master Admin flag.

| Method | Path | Body or query |
|---|---|---|
| GET | `/api/admin/overview` | |
| GET | `/api/admin/organizations` | `?q, status, planId, page, pageSize` |
| GET, PATCH | `/api/admin/organizations/:id` | `status`: `ACTIVE` or `SUSPENDED` |
| GET | `/api/admin/users` | `?q, page, pageSize` |
| PATCH | `/api/admin/users/:id` | `status`: `ACTIVE` or `DISABLED` |
| GET, POST | `/api/admin/plans` | `name, description, tier, monthlyPrice, yearlyPrice, currency, features, maxMembers` |
| PUT | `/api/admin/plans/:id` | Same as POST |
| PATCH | `/api/admin/plans/:id` | `isActive` |
| GET | `/api/admin/payments` | `?status, page, pageSize` |
| GET | `/api/admin/subscriptions` | `?page, pageSize` |

Prices are whole numbers in the smallest unit, so `99900` is ₹999.00.

## Examples

The `X-Requested-With` header is left out of these to keep them short.

### Register

```http
POST /api/auth/register
{ "name": "Asha Rao", "email": "asha@example.com", "password": "Passw0rd10", "organizationName": "Acme Studio" }

201 Created
Set-Cookie: session=...; HttpOnly; Secure; SameSite=Lax
{ "data": { "redirectTo": "/dashboard" } }
```

### Invite past the plan's limit

```http
POST /api/team/invitations
{ "name": "Dev Shah", "email": "dev@example.com", "role": "MEMBER" }

409 Conflict
{ "error": { "code": "PLAN_LIMIT_BLOCKED", "message": "The Free plan allows 3 members. Review your current plan and upcoming changes." } }
```

### Buy a plan

```http
POST /api/payments/orders
{ "planId": "8f14e45f-...", "billingCycle": "MONTHLY" }

201 Created
{ "data": { "keyId": "rzp_test_...", "orderId": "order_...", "amount": 99900, "currency": "INR",
  "description": "Pro (monthly)", "prefill": { "name": "Asha Rao", "email": "asha@example.com" } } }
```

After checkout:

```http
POST /api/payments/verify
{ "razorpay_order_id": "order_...", "razorpay_payment_id": "pay_...", "razorpay_signature": "9ef4d..." }

200 OK
{ "data": { "status": "PAID", "alreadyProcessed": false, "planChangePending": false } }
```

Sending it again returns `"alreadyProcessed": true` and changes nothing. A wrong signature returns `400 INVALID_SIGNATURE`.
When the payment is captured but the change cannot be applied yet, `planChangePending` is `true`. The organization admin can apply the paid change from Billing once the plan fits or the earlier scheduled change starts. No new payment is taken.

### Webhook

```http
POST /api/webhooks/razorpay
X-Razorpay-Signature: <HMAC-SHA256 of the raw body>

200 OK
{ "data": { "status": "processed" } }     or "duplicate", or "ignored"
```
