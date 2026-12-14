import { NextResponse, type NextRequest } from "next/server";

const SEEN = "radar-seen";

// There is no sign-in. The only thing decided here is the first visit to each deployment: a
// browser that has not opened this deployment yet lands on the front door (/welcome) once, and
// on Home from then on. A new deployment shows the front door again.
export function proxy(request: NextRequest) {
  const deployment = process.env.VERCEL_DEPLOYMENT_ID ?? "1";
  if (request.cookies.get(SEEN)?.value === deployment) return NextResponse.next();
  const welcome = request.nextUrl.clone();
  welcome.pathname = "/welcome";
  welcome.search = "";
  const response = NextResponse.redirect(welcome);
  response.cookies.set(SEEN, deployment, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return response;
}

export const config = { matcher: ["/"] };
