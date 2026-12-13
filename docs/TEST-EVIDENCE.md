# Tests

Run on 12 December 2026: **91 of 91 passed** on PostgreSQL 17. The initial run on 11 December passed 74 of 74 tests.

```bash
docker compose up -d
npm test
```

The tests call the real route handlers against a real PostgreSQL database named `tenantly_test`, which is built from the migrations. Only Razorpay's web API and email delivery are simulated; signatures are computed and checked for real.

## Required scenarios

| # | Scenario | Result | Where |
|---|---|---|---|
| 1 | Register organization A | Pass | `auth.test.ts` |
| 2 | Register organization B | Pass | `auth.test.ts` |
| 3 | Add a team member | Pass | `team.test.ts` |
| 4 | Reach the plan's member limit | Pass | `team.test.ts` |
| 5 | Attempt cross-tenant access | Pass | `tenancy.test.ts` |
| 6 | Sign in as Team Member | Pass | `auth.test.ts` |
| 7 | Sign in as Master Admin | Pass | `admin.test.ts` |
| 8 | Create and edit a plan | Pass | `admin.test.ts` |
| 9 | Successful payment | Pass (simulated gateway) | `payments.test.ts` |
| 10 | Cancelled or failed payment | Pass (simulated gateway) | `payments.test.ts` |
| 11 | Replayed callback or webhook | Pass (simulated gateway) | `payments.test.ts` |
| 12 | Suspend an organization | Pass | `admin.test.ts` |

## Do the tests catch real mistakes?

Five protections were removed from the code, one at a time. The tests failed each time, as they should.

| Protection removed | Caught |
|---|---|
| Organization filter on team members | Yes |
| Payment signature check | Yes |
| "Already paid" check | Yes |
| Master Admin check | Yes |
| Seat limit | Yes |

## Checked in a browser

In Microsoft Edge, against a freshly seeded database:

- All 15 screens at 375, 768 and 1440 pixels wide: no page scrolls sideways, and on the phone every button and field is at least 44 pixels tall. Some are in [screenshots](screenshots).
- Form errors and the password meter, searching members, inviting and accepting, a Team Member opening billing, suspending an organization by typing its name, and the suspended notice.
- Razorpay's checkout window opens under the Content-Security-Policy.

## Razorpay sandbox

- [x] Completed the ₹999 Pro monthly checkout using Razorpay Test Mode netbanking on 12 December 2026. Razorpay's Payments API returned `captured` with the matching order, amount and currency. PostgreSQL recorded `PAID` and the Pro subscription became `ACTIVE`.
- [x] Closed a separate Test Mode checkout while the workspace was on Free. PostgreSQL recorded `CANCELLED` with no linked subscription, and the workspace stayed on Free.
- [ ] Receive a signed delivery from Razorpay Test Mode and verify its recorded outcome.
- [ ] Redeliver the event and verify only one subscription change is applied.

## Full results from 11 December 2026

```
✓ admin.test.ts > #12 suspension > a disabled user is signed out and cannot sign in
✓ admin.test.ts > #12 suspension > a suspended organization loses access until reactivated, and others are unaffected
✓ admin.test.ts > #8 plans > a created or edited plan is saved and shows up in plan selection
✓ admin.test.ts > #8 plans > an edited limit is enforced straight away
✓ admin.test.ts > #8 plans > invalid and duplicate plans are refused
✓ admin.test.ts > Master Admin > #7 sees platform-wide figures and can reach every management endpoint
✓ admin.test.ts > Master Admin > can search and filter organizations
✓ admin.test.ts > Master Admin > lists come in pages of at most 50
✓ admin.test.ts > Master Admin > never receives a password hash
✓ admin.test.ts > Master Admin > the area is closed to every organization role, and tenant APIs to the Master Admin
✓ auth.test.ts > #6 a Team Member is refused every restricted action by the server
✓ auth.test.ts > password reset > an expired link is refused
✓ auth.test.ts > password reset > asking again cancels the earlier link
✓ auth.test.ts > password reset > does not reveal whether an email has an account
✓ auth.test.ts > password reset > the emailed link sets a new password once, and ends existing sessions
✓ auth.test.ts > registration > #1 registering creates the organization and its first Organization Admin
✓ auth.test.ts > registration > #2 a second organization is a separate tenant that shares nothing
✓ auth.test.ts > registration > is all-or-nothing: a duplicate email leaves no stray organization
✓ auth.test.ts > registration > refuses an attempt to self-assign Master Admin or another organization
✓ auth.test.ts > registration > returns field-level validation errors
✓ auth.test.ts > sessions > an account with an older hash can still log in, and is moved to the current one
✓ auth.test.ts > sessions > cross-site writes are refused
✓ auth.test.ts > sessions > expired sessions are refused
✓ auth.test.ts > sessions > login works, and wrong password and unknown email look identical
✓ auth.test.ts > sessions > logout ends the session on the server, not just in the browser
✓ auth.test.ts > sessions > passwords are stored only as salted hashes
✓ auth.test.ts > sessions > protected APIs refuse missing and forged sessions
✓ auth.test.ts > sessions > repeated failed logins are rate limited
✓ payments.test.ts > #10 unpaid, failed and forged payments never activate a plan > a cancelled checkout
✓ payments.test.ts > #10 unpaid, failed and forged payments never activate a plan > a failed payment
✓ payments.test.ts > #10 unpaid, failed and forged payments never activate a plan > a forged checkout response
✓ payments.test.ts > #10 unpaid, failed and forged payments never activate a plan > a payment for a cheap order cannot be used for an expensive one
✓ payments.test.ts > #10 unpaid, failed and forged payments never activate a plan > a payment of the wrong amount
✓ payments.test.ts > #10 unpaid, failed and forged payments never activate a plan > a webhook with a bad signature
✓ payments.test.ts > #10 unpaid, failed and forged payments never activate a plan > choosing a paid plan or opening an order changes nothing
✓ payments.test.ts > #11 replays > a retry after a failure works, and a late failure event cannot undo a paid order
✓ payments.test.ts > #11 replays > the callback and different webhook events for one payment apply once between them
✓ payments.test.ts > #11 replays > the same browser callback, repeated and in parallel, applies once
✓ payments.test.ts > #11 replays > the same webhook event delivered again is a no-op
✓ payments.test.ts > plan changes > a billing cycle ends on a real date
✓ payments.test.ts > plan changes > a move to the free plan waits, needs no payment, and can be undone
✓ payments.test.ts > plan changes > a paid downgrade waits for the current period to end
✓ payments.test.ts > plan changes > a plan too small for the current team is refused
✓ payments.test.ts > plan changes > an expired subscription makes the workspace read-only until a plan is chosen
✓ payments.test.ts > plan changes > an upgrade is immediate and replaces the old plan
✓ payments.test.ts > plan changes > features outside the plan are refused by the server
✓ payments.test.ts > plan changes > the database refuses overlapping live subscriptions
✓ payments.test.ts > plan changes > upgrading moves already-paid future time back instead of losing it
✓ payments.test.ts > successful payment > #9 a verified payment activates exactly the plan that was bought
✓ payments.test.ts > successful payment > an authorized payment is captured before anything is activated
✓ payments.test.ts > successful payment > the amount is set by the server; a price sent by the browser is refused
✓ payments.test.ts > successful payment > the webhook alone activates the plan when the browser never comes back
✓ team.test.ts > invitations > a removed member can be re-invited, but must prove their existing password
✓ team.test.ts > invitations > a revoked one stops working, frees its seat and is logged
✓ team.test.ts > invitations > cannot poach someone who already belongs to another organization
✓ team.test.ts > invitations > work once, only until they expire, and never expose the stored hash
✓ team.test.ts > team > #3 an added member is linked to the right organization with the assigned role
✓ team.test.ts > team > #4 the plan's member limit is enforced and existing data stays intact
✓ team.test.ts > team > a manager sees the team and billing but cannot change members, the plan or the organization
✓ team.test.ts > team > a role change applies to the member's very next request
✓ team.test.ts > team > an admin cannot lock themselves out
✓ team.test.ts > team > deactivating or removing a member ends their access at once
✓ team.test.ts > team > nobody can be made an Organization Admin
✓ team.test.ts > team > reactivating a member needs a free seat too
✓ team.test.ts > team > simultaneous invites cannot exceed the limit
✓ team.test.ts > team > two admins demoting each other at once still leaves one admin
✓ tenancy.test.ts > #5 cross-tenant access > B's data never appears in any list A can read
✓ tenancy.test.ts > #5 cross-tenant access > a team member sees and updates only their own tasks inside their organization
✓ tenancy.test.ts > #5 cross-tenant access > an organization id in the URL is ignored, and one in the body is refused
✓ tenancy.test.ts > #5 cross-tenant access > cannot edit, deactivate, promote or remove B's members
✓ tenancy.test.ts > #5 cross-tenant access > cannot revoke B's invitations
✓ tenancy.test.ts > #5 cross-tenant access > cannot see B's payments, or verify or cancel B's orders
✓ tenancy.test.ts > #5 cross-tenant access > cannot update or delete B's tasks, or assign its own tasks to B's members
✓ tenancy.test.ts > #5 cross-tenant access > the database itself refuses a task assigned across organizations
```
