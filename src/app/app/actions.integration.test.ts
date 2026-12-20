import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const RUN = process.env.RUN_LOCAL_DB_TESTS === "1";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

let currentUserId = "";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({
  revalidatePath: () => {},
}));
mock.module("@/lib/auth/require-user", () => ({
  requireUser: async () => currentUserId,
}));

const { createMachineAction, revokeMachineAction } = await import("./actions");

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ownerId = `itest-action-owner-${suffix}`;
const otherId = `itest-action-other-${suffix}`;
const machineName = `action-owned-${suffix}`;

let admin: SupabaseClient | null = null;

function getAdmin(): SupabaseClient {
  if (!admin) {
    throw new Error("admin client not initialized");
  }
  return admin;
}

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    data.set(key, value);
  }
  return data;
}

describe.skipIf(!RUN)("machine UI server actions", () => {
  beforeAll(async () => {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      throw new Error(
        "RUN_LOCAL_DB_TESTS requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
      );
    }
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await getAdmin()
      .from("profiles")
      .insert([{ clerk_user_id: ownerId }, { clerk_user_id: otherId }]);
    expect(error).toBeNull();
  });

  afterAll(async () => {
    if (!admin) {
      return;
    }
    const { data: machines } = await admin
      .from("machines")
      .select("id")
      .in("owner_id", [ownerId, otherId]);
    const ids = (machines ?? []).map(
      (machine) => (machine as { id: string }).id,
    );
    if (ids.length > 0) {
      await admin.from("audit_logs").delete().in("target", ids);
    }
    await admin.from("machines").delete().in("owner_id", [ownerId, otherId]);
    await admin
      .from("profiles")
      .delete()
      .in("clerk_user_id", [ownerId, otherId]);
  });

  test("non-owner cannot revoke another owner's machine through the action", async () => {
    currentUserId = ownerId;
    const created = await createMachineAction(
      null,
      formData({ name: machineName }),
    );
    expect(created).toEqual({ error: null, name: "" });

    const { data: machine, error: loadError } = await getAdmin()
      .from("machines")
      .select("id, owner_id, state, revoked_at")
      .eq("owner_id", ownerId)
      .eq("name", machineName)
      .single();
    expect(loadError).toBeNull();
    const machineId = (machine as { id: string }).id;

    currentUserId = otherId;
    const result = await revokeMachineAction(null, formData({ machineId }));

    expect(result).toEqual({
      error: "Machine not found or you don't have access to it.",
    });

    const { data: after, error: afterError } = await getAdmin()
      .from("machines")
      .select("state, revoked_at")
      .eq("id", machineId)
      .single();
    expect(afterError).toBeNull();
    expect(after).toEqual({ state: "pending", revoked_at: null });

    const { data: revokedAudit } = await getAdmin()
      .from("audit_logs")
      .select("id")
      .eq("target", machineId)
      .eq("action", "machine_revoked");
    expect(revokedAudit).toEqual([]);
  });

  test("owner can revoke their own machine through the action", async () => {
    currentUserId = ownerId;
    const ownedName = `${machineName}-owner`;
    const created = await createMachineAction(
      null,
      formData({ name: ownedName }),
    );
    expect(created).toEqual({ error: null, name: "" });

    const { data: machine, error: loadError } = await getAdmin()
      .from("machines")
      .select("id")
      .eq("owner_id", ownerId)
      .eq("name", ownedName)
      .single();
    expect(loadError).toBeNull();
    const machineId = (machine as { id: string }).id;

    const result = await revokeMachineAction(null, formData({ machineId }));
    expect(result).toEqual({ error: null });

    const { data: afterRevoke, error: revokeLoadError } = await getAdmin()
      .from("machines")
      .select("state")
      .eq("id", machineId)
      .single();
    expect(revokeLoadError).toBeNull();
    expect((afterRevoke as { state: string }).state).toBe("revoked");

    const { data: audit } = await getAdmin()
      .from("audit_logs")
      .select("actor, action, target")
      .eq("target", machineId)
      .eq("action", "machine_revoked");
    expect(audit).toEqual([
      { actor: ownerId, action: "machine_revoked", target: machineId },
    ]);
  });
});
