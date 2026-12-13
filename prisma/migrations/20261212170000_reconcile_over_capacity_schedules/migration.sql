-- Keep captured payments available for reconciliation and preserve each original scheduled row in history.
WITH over_capacity AS MATERIALIZED (
  SELECT s.id, s."billingCycle", p.name
  FROM "Subscription" AS s
  JOIN "Plan" AS p ON p.id = s."planId"
  WHERE s.status = 'ACTIVE'
    AND s."startsAt" > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
    AND p."maxMembers" < (
      (SELECT count(*) FROM "Membership" AS m WHERE m."organizationId" = s."organizationId" AND m.status = 'ACTIVE')
      + (SELECT count(*) FROM "Invitation" AS i WHERE i."organizationId" = s."organizationId"
        AND i."expiresAt" > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'))
    )
), pending_payments AS (
  UPDATE "Payment" AS payment
  SET "subscriptionId" = NULL,
    "failureReason" = 'This plan change is pending because the team exceeds the seat limit. Reduce the seat count and apply it from Billing.',
    "updatedAt" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
  FROM over_capacity AS original
  WHERE payment."subscriptionId" = original.id
    AND payment.status = 'PAID'
    AND payment."razorpayPaymentId" IS NOT NULL
    AND payment."paidAt" IS NOT NULL
  RETURNING original.id
), cancelled AS (
  UPDATE "Subscription" AS subscription
  SET status = 'CANCELLED', "updatedAt" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
  FROM over_capacity AS original
  WHERE subscription.id = original.id
    AND (original."billingCycle" IS NULL OR original.id IN (SELECT id FROM pending_payments))
  RETURNING subscription."organizationId", original."billingCycle", original.name
)
INSERT INTO "AuditLog" (id, "organizationId", action, message, "createdAt")
SELECT gen_random_uuid()::text, "organizationId",
  CASE WHEN "billingCycle" IS NULL THEN 'subscription.schedule_cancelled' ELSE 'payment.plan_pending' END,
  CASE WHEN "billingCycle" IS NULL THEN name || ' plan change was cancelled because the team exceeds the seat limit.'
    ELSE name || ' payment was preserved. The plan change is pending until the team fits the seat limit.' END,
  (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
FROM cancelled;
