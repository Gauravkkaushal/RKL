import { NextResponse, type NextRequest } from "next/server";

const RAZORPAY = "https://*.razorpay.com";

/** Only sets the Content-Security-Policy. Authorization never belongs here: every page and route checks for itself. */
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const evalInDev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${RAZORPAY}${evalInDev}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${RAZORPAY}`,
    `connect-src 'self' ${RAZORPAY}`,
    `frame-src ${RAZORPAY}`,
    `form-action 'self' ${RAZORPAY}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");

  // Next.js reads the nonce from the request header and puts it on its own inline scripts.
  const headers = new Headers(req.headers);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = { matcher: "/((?!api/|_next/static|_next/image|icon.svg).*)" };
