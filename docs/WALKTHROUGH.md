# Walkthrough

A script for a demo of about eight minutes, then questions a reviewer is likely to ask.

Before you start: seed the database, set the Razorpay test keys, and open two browsers, one normal and one private.

## Demo

| Time | Do | Say |
|---|---|---|
| 0:00 | Show the folder tree in the README | One Next.js app. Route handlers are thin; business rules live in `src/server/services`. |
| 0:45 | Register a new organization | Organization, admin and free plan are created in one transaction. |
| 1:30 | Invite people until it refuses | Free allows three seats. The server refuses, even for simultaneous requests, because it locks the organization first. |
| 2:15 | In the private window, accept an invite | A Team Member sees fewer pages. Open `/team` by hand: the server refuses, so hiding the link is not the security. |
| 3:00 | Show `orgContext()` in `session.ts` | The organization and role come from the database on every request, never from the browser. |
| 3:45 | Plans → upgrade to Pro → close the checkout | The payment shows as cancelled and the plan hasn't changed. |
| 4:15 | Upgrade again and pay with a Razorpay test card | The server verified it and the plan is active. |
| 5:00 | Show `settle()` in `payments.ts` | The callback and the webhook both end here. The lock and the paid check make repeats harmless. |
| 6:00 | Sign in as Master Admin | Separate console, with a flag no API can set. |
| 6:30 | Edit a plan, then suspend the organization | The limit applies at once. The private window loses access on its next click. |
| 7:15 | Run `npm test` | All 12 scenarios, against a real PostgreSQL database. |

## Questions to expect

**What stops me editing an id in the URL to see another company's data?**
Every query also filters by the organization id from my session. Another tenant's id returns 404. `tests/tenancy.test.ts` tries it on every kind of record.

**Why sessions in the database instead of JWTs?**
I need to cut someone off immediately when they are removed or suspended. A JWT stays valid until it expires.

**What if the customer pays, then closes the tab?**
Razorpay's webhook reaches the same code and activates the plan.

**What if the webhook and the browser arrive together?**
Both lock the organization row, so one waits. It then sees the payment is already PAID and stops.

**Is checking the signature enough?**
It proves Razorpay issued that payment for that order. I also fetch the payment, because it could be authorized but not captured, and I compare the amount.

**How do subscriptions expire without a scheduled job?**
A plan is current if now is between its start and end dates. Nothing has to run for it to expire.

**How does someone become Master Admin?**
Only through the seed script. Registration refuses fields it doesn't expect, and no API writes that column.

**What would you add next?**
Automatic renewals with Razorpay Subscriptions, a switcher for people in several organizations, and PostgreSQL row-level security as a third isolation layer.
