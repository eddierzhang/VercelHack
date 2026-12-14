import { NextResponse, type NextRequest } from "next/server";

const SEEN = "radar-seen";

// There is no sign-in. The only thing decided here is the first visit: someone who has never
// opened the site lands on the front door (/welcome) once, and on Home from then on.
export function proxy(request: NextRequest) {
  if (request.cookies.has(SEEN)) return NextResponse.next();
  const welcome = request.nextUrl.clone();
  welcome.pathname = "/welcome";
  welcome.search = "";
  const response = NextResponse.redirect(welcome);
  response.cookies.set(SEEN, "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return response;
}

export const config = { matcher: ["/"] };
