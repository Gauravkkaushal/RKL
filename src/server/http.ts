import "server-only";
import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import { z, ZodError } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { Permission } from "@/lib/permissions";
import { AppError } from "./errors";
import { adminContext, orgContext, SESSION_COOKIE, sessionCookie, type AdminContext, type OrgContext } from "./session";

// Every dynamic route here names its segment [id]; the rest never read it.
type Params = { id: string };
type RouteContext = { params: Promise<Record<string, string>> };
type Result = Promise<unknown>;

const errorJson = (status: number, code: string, message: string, fields?: unknown, headers?: HeadersInit) =>
  NextResponse.json({ error: { code, message, fields } }, { status, headers });

function errorResponse(err: unknown) {
  if (err instanceof AppError) return errorJson(err.status, err.code, err.message, undefined, err.headers);
  if (err instanceof ZodError) {
    const { fieldErrors, formErrors } = z.flattenError(err);
    return errorJson(400, "VALIDATION_ERROR", formErrors[0] ?? "Check the highlighted fields.", fieldErrors);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return errorJson(409, "CONFLICT", "That already exists.");
    if (err.code === "P2025") return errorJson(404, "NOT_FOUND", "Not found.");
  }
  console.error(err);
  return errorJson(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
}

/** CSRF defence on top of the SameSite cookie: another site can't send this header, or our Origin. */
function assertSameOrigin(req: NextRequest) {
  if (req.method === "GET") return;
  const origin = req.headers.get("origin");
  const isOurs = !origin || (URL.canParse(origin) && new URL(origin).host === req.headers.get("host"));
  if (!isOurs || req.headers.get("x-requested-with") !== "fetch")
    throw new AppError(403, "BAD_ORIGIN", "Cross-site request refused.");
}

/** Wraps a handler: JSON out, consistent errors, no stack traces. Not for browsers: it skips the CSRF check. */
export function webhookRoute(fn: (req: NextRequest, params: Params) => Result) {
  return async (req: NextRequest, { params }: RouteContext) => {
    try {
      const result = await fn(req, (await params) as Params);
      return result instanceof Response ? result : NextResponse.json({ data: result ?? { ok: true } });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export const publicRoute = (fn: (req: NextRequest, params: Params) => Result) =>
  webhookRoute(async (req, params) => {
    assertSameOrigin(req);
    return fn(req, params);
  });

const token = (req: NextRequest) => req.cookies.get(SESSION_COOKIE)?.value;

/** Tenant route: authenticates, resolves the organization, then checks role, plan and suspension. */
export const orgRoute = (permission: Permission, fn: (ctx: OrgContext, req: NextRequest, params: Params) => Result) =>
  publicRoute(async (req, params) => fn(await orgContext(token(req), permission), req, params));

export const adminRoute = (fn: (ctx: AdminContext, req: NextRequest, params: Params) => Result) =>
  publicRoute(async (req, params) => fn(await adminContext(token(req)), req, params));

export async function readRawBody(req: NextRequest, maxBytes: number) {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return body + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new AppError(413, "PAYLOAD_TOO_LARGE", "The request body is too large.");
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readBody<T extends z.ZodType>(req: NextRequest, schema: T): Promise<z.output<T>> {
  let json: unknown;
  try {
    json = JSON.parse(await readRawBody(req, 64 * 1024));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "INVALID_JSON", "The request body must be JSON.");
  }
  return schema.parse(json);
}

export const created = (data: unknown) => NextResponse.json({ data }, { status: 201 });

type Paging = { page: number; pageSize: number };

export const query = (req: NextRequest) => Object.fromEntries(req.nextUrl.searchParams);

/** A list that the database already paged. */
export const listJson = ({ items, total }: { items: unknown[]; total: number }, { page, pageSize }: Paging) =>
  NextResponse.json({ data: items, meta: { page, pageSize, total } });

/** Sets the session cookie. */
export function signedIn(token: string, redirectTo: string, status = 200) {
  const res = NextResponse.json({ data: { redirectTo } }, { status });
  res.cookies.set(SESSION_COOKIE, token, sessionCookie);
  return res;
}

/** Only use a single IP provided by a deployment's trusted ingress. */
export function clientIp(req: NextRequest) {
  const header = process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : process.env.TRUSTED_CLIENT_IP_HEADER;
  const address = header ? req.headers.get(header)?.trim() : undefined;
  return address && isIP(address) ? address : "unknown";
}
