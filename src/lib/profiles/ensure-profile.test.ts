import { expect, test } from "bun:test";
import {
  ensureProfile,
  type ProfileSupabaseClient,
  type ProfileUpsertError,
} from "./ensure-profile";

function createMockClient(options?: { failError?: ProfileUpsertError }) {
  const rows = new Map<string, { clerk_user_id: string }>();
  const upsertOptions: Array<{
    onConflict: "clerk_user_id";
    ignoreDuplicates: true;
  }> = [];
  let calls = 0;

  const client: ProfileSupabaseClient = {
    from(table) {
      expect(table).toBe("profiles");
      return {
        upsert(values, upsertOption) {
          calls += 1;
          upsertOptions.push(upsertOption);
          if (options?.failError) {
            return Promise.resolve({ error: options.failError });
          }
          if (!rows.has(values.clerk_user_id)) {
            rows.set(values.clerk_user_id, values);
          }
          return Promise.resolve({ error: null });
        },
      };
    },
  };

  return {
    client,
    get calls() {
      return calls;
    },
    get rows() {
      return rows;
    },
    upsertOptions,
  };
}

test("ensureProfile creates one profile across repeated calls", async () => {
  const mock = createMockClient();

  await ensureProfile(mock.client, "user_123");
  await ensureProfile(mock.client, "user_123");

  expect(mock.calls).toBe(2);
  expect(mock.rows.size).toBe(1);
  expect(mock.rows.get("user_123")).toEqual({ clerk_user_id: "user_123" });
  expect(mock.upsertOptions).toEqual([
    { onConflict: "clerk_user_id", ignoreDuplicates: true },
    { onConflict: "clerk_user_id", ignoreDuplicates: true },
  ]);
});

test("ensureProfile rejects empty user ids", async () => {
  const mock = createMockClient();

  await expect(ensureProfile(mock.client, "   ")).rejects.toThrow(
    "clerkUserId is required",
  );
  expect(mock.calls).toBe(0);
});

test("ensureProfile surfaces database errors with their cause", async () => {
  const databaseError: ProfileUpsertError = {
    message: "database unavailable",
    code: "08006",
    details: "connection failed",
  };
  const mock = createMockClient({ failError: databaseError });

  let caught: unknown;
  try {
    await ensureProfile(mock.client, "user_123");
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(Error);
  expect((caught as Error).message).toBe(
    "Unable to ensure profile: database unavailable",
  );
  expect((caught as Error).cause).toBe(databaseError);
});
