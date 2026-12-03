import { NextResponse, type NextRequest } from "next/server";

// Fast cookie-presence check. Real session validation happens on the server
// in every page, server action and API route.
export function proxy(request: NextRequest) {
  const hasCookie = request.cookies.has("pl_session");
  const { pathname } = request.nextUrl;

  if (!hasCookie && pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|kuromi/|favicon.ico|icon.svg|robots.txt).*)"],
};
