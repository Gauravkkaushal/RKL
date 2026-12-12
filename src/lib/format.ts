export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" }).format(
    amount / 100,
  );

const inIndia = { timeZone: "Asia/Kolkata" };
export const date = (d: Date) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", ...inIndia }).format(d);
export const time = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeStyle: "short", ...inIndia }).format(d);
export const dateTime = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", ...inIndia }).format(d);

export const TASK_STATUSES = { TODO: "To do", IN_PROGRESS: "In progress", DONE: "Done" };

/** What a subscription row means right now, from its stored status and dates. */
export function subscriptionState(s: { status: string; startsAt: Date; endsAt: Date | null }) {
  const now = new Date();
  if (s.status !== "ACTIVE") return s.status;
  if (s.startsAt > now) return "SCHEDULED";
  return s.endsAt && s.endsAt <= now ? "EXPIRED" : "ACTIVE";
}
