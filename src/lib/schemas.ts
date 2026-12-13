import { z } from "zod";
import { FEATURES, type Feature } from "./permissions";

// Shared by the browser forms and the API, so both sides apply identical rules.
// Request bodies are strict: a field that isn't listed, such as `role` or `organizationId`, is refused.

const name = z.string().trim().min(2, "Enter at least 2 characters").max(80, "Use 80 characters or fewer");
const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));
const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use 128 characters or fewer")
  .regex(/[a-zA-Z]/, "Include at least one letter")
  .regex(/\d/, "Include at least one number");
/** 0 (too short) to 4 (strong). Length counts most, because it is what slows guessing down. */
export const passwordScore = (p: string) =>
  p.length < 10
    ? 0
    : 1 + Number(p.length >= 14) + Number(/[a-z]/.test(p) && /[A-Z]/.test(p)) + Number(/[^a-zA-Z0-9]/.test(p));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .nullish()
    .transform((v) => v || null);
const token = z.string().min(1).max(200);
const id = z.string().min(1).max(64);

const orgDetails = {
  industry: optionalText(80),
  phone: optionalText(20).refine((v) => !v || /^[+\d][\d\s-]{5,}$/.test(v), "Enter a valid phone number"),
};

export const registerSchema = z.strictObject({ name, email, password, organizationName: name, ...orgDetails });
export const loginSchema = z.strictObject({ email, password: z.string().min(1, "Enter your password").max(128) });
export const forgotPasswordSchema = z.strictObject({ email });
export const resetPasswordSchema = z.strictObject({ token, password });
export const acceptInviteSchema = z.strictObject({ token, password });

export const orgUpdateSchema = z.strictObject({
  name,
  ...orgDetails,
  website: optionalText(200).refine((v) => !v || /^https?:\/\/\S+\.\S+/.test(v), "Start with http:// or https://"),
  address: optionalText(300),
});

// Nobody can be made an Organization Admin: only registering an organization does that.
const role = z.enum(["MANAGER", "MEMBER"]);
export const inviteSchema = z.strictObject({ name, email, role });
export const memberUpdateSchema = z
  .strictObject({ name, role, status: z.enum(["ACTIVE", "INACTIVE"]) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

const title = z.string().trim().min(2, "Enter at least 2 characters").max(200, "Use 200 characters or fewer");
const assigneeId = id
  .nullish()
  .or(z.literal(""))
  .transform((v) => v || null);
export const taskSchema = z.strictObject({ title, assigneeId });
export const taskUpdateSchema = z
  .strictObject({ title, assigneeId, status: z.enum(["TODO", "IN_PROGRESS", "DONE"]) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const orderSchema = z.strictObject({ planId: id, billingCycle: z.enum(["MONTHLY", "YEARLY"]) });
export const freePlanSchema = z.strictObject({ planId: id });
export const verifySchema = z.strictObject({
  razorpay_order_id: id,
  razorpay_payment_id: id,
  razorpay_signature: z.string().min(1).max(256),
});
export const paymentOrderSchema = z.strictObject({ razorpay_order_id: id });

/** Prices are integers in the currency's smallest unit (paise). Razorpay's minimum is 100. */
const price = z
  .number("Enter a price")
  .int()
  .min(0, "Price cannot be negative")
  .max(100_000_000, "Price is too high")
  .refine((v) => v === 0 || v >= 100, "The minimum paid price is 1.00");
export const planSchema = z
  .strictObject({
    name,
    description: z.string().trim().min(2, "Enter a short description").max(300),
    tier: z.coerce.number("Enter a number").int("Use a whole number").min(0).max(100),
    monthlyPrice: price,
    yearlyPrice: price,
    currency: z.enum(["INR", "USD"]),
    features: z.array(z.enum(Object.keys(FEATURES) as Feature[])),
    maxMembers: z.coerce.number("Enter a number").int("Use a whole number").min(1, "At least 1").max(10_000),
  })
  .refine((p) => (p.monthlyPrice === 0) === (p.yearlyPrice === 0), {
    path: ["yearlyPrice"],
    message: "Set both prices to 0 for a free plan, or both above 0",
  });
export const planStatusSchema = z.strictObject({ isActive: z.boolean() });
export const orgStatusSchema = z.strictObject({ status: z.enum(["ACTIVE", "SUSPENDED"]) });
export const userStatusSchema = z.strictObject({ status: z.enum(["ACTIVE", "DISABLED"]) });

/** List filters from a URL. Bad values fall back to "no filter" instead of failing the page. */
const listFilters = {
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
  pageSize: z.coerce.number().int().min(1).max(50).catch(20),
};
export const orgFilterSchema = z.object({
  ...listFilters,
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional().catch(undefined),
  planId: id.optional().catch(undefined),
});
export const memberFilterSchema = z.object({
  q: listFilters.q,
  status: z.enum(["ACTIVE", "INACTIVE"]).optional().catch(undefined),
});
export const userFilterSchema = z.object(listFilters);
export const pageSchema = userFilterSchema.pick({ page: true, pageSize: true });
export const pageWindow = ({ page, pageSize }: z.output<typeof pageSchema>) => ({
  skip: (page - 1) * pageSize,
  take: pageSize,
});
export const paymentFilterSchema = z.object({
  page: listFilters.page,
  pageSize: listFilters.pageSize,
  status: z.enum(["CREATED", "PAID", "FAILED", "CANCELLED"]).optional().catch(undefined),
});
