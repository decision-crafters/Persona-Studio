import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Cookie-presence redirect only (plan.md). This is never the authorization boundary:
 * every page, action and route still calls requireOwner(). The studio layout sends
 * visitors to /setup when no owner exists yet.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/sign-in";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  // Pages only: skip auth endpoints, other APIs (they return 401 themselves), setup/sign-in,
  // the public demo (/try, 016 R9), the front-end mockup (/mockup, synthetic data only),
  // static assets, and the workflow engine's runtime routes (007, /.well-known/workflow/).
  matcher: [
    "/((?!api/|_next/|\\.well-known/workflow/|setup|sign-in|try|mockup(?:/|$)|favicon|icon|apple-icon|.*\\.[a-zA-Z0-9]+$).+)",
  ],
};
