import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { protectAppRoute } from "@/lib/auth/require-app-auth";

export default clerkMiddleware(async (auth, request) => {
  await protectAppRoute(auth, request.nextUrl.pathname);
  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!api/bootstrap(?:/|$)|_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/((?!api/bootstrap(?:/|$))(?:api|trpc).*)",
  ],
};
