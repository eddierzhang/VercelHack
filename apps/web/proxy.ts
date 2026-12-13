import { NextResponse, type NextRequest } from "next/server";
import { cookieHasToken } from "@engine/gate";

// Sample-data pages anyone may read. Everything else shows company data and needs the passcode.
const PUBLIC = [/^\/sign-in$/, /^\/briefs\/sample(\/download)?$/, /^\/brief\.html$/, /^\/demo\//];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.some((pattern) => pattern.test(pathname))) return NextResponse.next();
  const passcode = process.env.RADAR_PASSCODE;
  // On a developer's machine with no passcode set, the gate is open. Anywhere else it fails closed.
  if (!passcode && process.env.NODE_ENV !== "production" && !process.env.VERCEL) return NextResponse.next();
  if (cookieHasToken(request.headers.get("cookie"), passcode)) return NextResponse.next();
  const signIn = request.nextUrl.clone();
  signIn.pathname = "/sign-in";
  signIn.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|.*\\.(?:svg|png|ico)$).*)"],
};
