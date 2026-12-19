import { beforeEach, expect, mock, test } from "bun:test";

let authState: { userId: string | null } = { userId: null };
const ensureProfileCalls: string[] = [];
const redirectCalls: string[] = [];

class RedirectSignal extends Error {}

mock.module("@clerk/nextjs/server", () => ({
  auth: async () => authState,
}));

mock.module("next/navigation", () => ({
  redirect: (url: string): never => {
    redirectCalls.push(url);
    throw new RedirectSignal(url);
  },
}));

mock.module("@/lib/profiles/profile-store", () => ({
  ensureProfileForUser: async (userId: string) => {
    ensureProfileCalls.push(userId);
  },
}));

const { requireUser } = await import("./require-user");

beforeEach(() => {
  authState = { userId: null };
  ensureProfileCalls.length = 0;
  redirectCalls.length = 0;
});

test("requireUser redirects unauthenticated requests to sign in", async () => {
  await expect(requireUser()).rejects.toThrow(RedirectSignal);
  expect(redirectCalls).toEqual(["/sign-in"]);
  expect(ensureProfileCalls).toEqual([]);
});

test("requireUser ensures the profile and returns the user id", async () => {
  authState = { userId: "user_123" };

  await expect(requireUser()).resolves.toBe("user_123");
  expect(ensureProfileCalls).toEqual(["user_123"]);
  expect(redirectCalls).toEqual([]);
});
