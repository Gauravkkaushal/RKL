import { NextResponse } from "next/server";
import { publicRoute } from "@/server/http";
import { logout } from "@/server/services/auth";
import { SESSION_COOKIE } from "@/server/session";

export const POST = publicRoute(async (req) => {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (token) await logout(token);
  const res = NextResponse.json({ data: { redirectTo: "/login" } });
  res.cookies.delete(SESSION_COOKIE);
  return res;
});
