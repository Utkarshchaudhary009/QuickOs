import { expect, test } from "bun:test";
import { isProtectedAppPath, protectAppRoute } from "./require-app-auth";

function createAuth() {
  let protectCalls = 0;
  return {
    auth: {
      protect: async () => {
        protectCalls += 1;
      },
    },
    get protectCalls() {
      return protectCalls;
    },
  };
}

test("isProtectedAppPath matches only /app and nested app paths", () => {
  expect(isProtectedAppPath("/app")).toBe(true);
  expect(isProtectedAppPath("/app/machines")).toBe(true);
  expect(isProtectedAppPath("/")).toBe(false);
  expect(isProtectedAppPath("/sign-in")).toBe(false);
  expect(isProtectedAppPath("/appetizer")).toBe(false);
});

test("protectAppRoute protects /app routes", async () => {
  for (const pathname of ["/app", "/app/machines"]) {
    const mock = createAuth();
    await protectAppRoute(mock.auth, pathname);
    expect(mock.protectCalls).toBe(1);
  }
});

test("protectAppRoute leaves public routes unprotected", async () => {
  for (const pathname of ["/", "/sign-in", "/sign-up", "/appetizer"]) {
    const mock = createAuth();
    await protectAppRoute(mock.auth, pathname);
    expect(mock.protectCalls).toBe(0);
  }
});
