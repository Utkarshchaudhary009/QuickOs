import { describe, expect, mock, test } from "bun:test";

mock.module("@clerk/nextjs/server", () => ({
  clerkMiddleware: (handler: unknown) => handler,
}));

const { config } = await import("./proxy");

const matchers = config.matcher.map((source) => new RegExp(`^${source}$`));

function matchesMiddleware(pathname: string): boolean {
  return matchers.some((matcher) => matcher.test(pathname));
}

describe("proxy middleware matcher", () => {
  test.each(["/api/bootstrap", "/api/bootstrap/", "/api/bootstrap/token"])(
    "excludes bootstrap route: %s",
    (pathname) => {
      expect(matchesMiddleware(pathname)).toBe(false);
    },
  );

  test.each([
    "/api/other",
    "/api/bootstrap-admin",
    "/trpc/x",
    "/app",
    "/sign-in",
  ])("keeps other routes in middleware: %s", (pathname) => {
    expect(matchesMiddleware(pathname)).toBe(true);
  });
});
