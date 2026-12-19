import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { MachineState } from "./lifecycle";
import type { MachineErrorCode } from "./service";

const RUN = process.env.RUN_LOCAL_DB_TESTS === "1";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

let currentUserId = "";

mock.module("server-only", () => ({}));
mock.module("@/lib/auth/require-user", () => ({
  requireUser: async () => currentUserId,
}));

const { MachineServiceError, createMachine, transitionMachine } = await import(
  "./service"
);

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ownerId = `itest-owner-${suffix}`;
const otherId = `itest-other-${suffix}`;
const runner = { kind: "system", name: "runner" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let admin: SupabaseClient | null = null;
let counter = 0;

function getAdmin(): SupabaseClient {
  if (!admin) {
    throw new Error("admin client not initialized");
  }
  return admin;
}

async function expectServiceError(
  promise: Promise<unknown>,
  code: MachineErrorCode,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(MachineServiceError);
  expect((caught as InstanceType<typeof MachineServiceError>).code).toBe(code);
}

async function loadMachine(machineId: string) {
  const { data, error } = await getAdmin()
    .from("machines")
    .select("id, owner_id, name, state, revoked_at")
    .eq("id", machineId)
    .single();
  expect(error).toBeNull();
  return data as {
    id: string;
    owner_id: string;
    name: string;
    state: string;
    revoked_at: string | null;
  };
}

async function loadAudit(machineId: string, action?: string) {
  let query = getAdmin()
    .from("audit_logs")
    .select("actor, action, target, metadata")
    .eq("target", machineId);
  if (action) {
    query = query.eq("action", action);
  }
  const { data, error } = await query;
  expect(error).toBeNull();
  return (data ?? []) as Array<{
    actor: string;
    action: string;
    target: string;
    metadata: Record<string, string>;
  }>;
}

const PATHS: Record<Exclude<MachineState, "revoked">, MachineState[]> = {
  pending: [],
  starting: ["starting"],
  running: ["starting", "running"],
  stopping: ["starting", "running", "stopping"],
  stopped: ["starting", "running", "stopping", "stopped"],
  failed: ["starting", "failed"],
};

async function createInState(state: Exclude<MachineState, "revoked">) {
  counter += 1;
  const created = await createMachine({ name: `machine-${state}-${counter}` });
  for (const to of PATHS[state]) {
    await transitionMachine({ machineId: created.id, to, actor: runner });
  }
  return created.id;
}

describe.skipIf(!RUN)("machine lifecycle service", () => {
  beforeAll(async () => {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      throw new Error(
        "RUN_LOCAL_DB_TESTS requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
      );
    }
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    currentUserId = ownerId;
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

  test("creates a pending machine for the authenticated user with an audit row", async () => {
    const created = await createMachine({ name: "  alpha  " });

    expect(created.state).toBe("pending");
    expect(created.id).toMatch(UUID);

    const machine = await loadMachine(created.id);
    expect(machine.owner_id).toBe(ownerId);
    expect(machine.name).toBe("alpha");
    expect(machine.state).toBe("pending");
    expect(machine.revoked_at).toBeNull();

    const audit = await loadAudit(created.id, "machine_created");
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actor).toBe(ownerId);
    expect(audit[0]?.metadata).toEqual({ state: "pending" });
  });

  test("walks the allowed transitions and records each audit row", async () => {
    const created = await createMachine({ name: "walk" });

    await transitionMachine({
      machineId: created.id,
      to: "starting",
      actor: { kind: "machine", machineId: created.id },
    });
    await transitionMachine({
      machineId: created.id,
      to: "running",
      actor: runner,
    });
    await transitionMachine({ machineId: created.id, to: "stopping" });
    await transitionMachine({
      machineId: created.id,
      to: "stopped",
      actor: runner,
    });

    const machine = await loadMachine(created.id);
    expect(machine.state).toBe("stopped");

    const starting = await loadAudit(created.id, "machine_starting");
    expect(starting[0]?.actor).toBe(`machine:${created.id}`);
    expect(starting[0]?.metadata).toEqual({ from: "pending", to: "starting" });

    const running = await loadAudit(created.id, "machine_running");
    expect(running[0]?.actor).toBe("system:runner");

    const stopping = await loadAudit(created.id, "machine_stopping");
    expect(stopping[0]?.actor).toBe(ownerId);

    const stopped = await loadAudit(created.id, "machine_stopped");
    expect(stopped[0]?.metadata).toEqual({ from: "stopping", to: "stopped" });
  });

  test("rejects invalid transitions without changing state", async () => {
    const created = await createMachine({ name: "invalid" });

    await expectServiceError(
      transitionMachine({ machineId: created.id, to: "running" }),
      "invalid_transition",
    );

    const machine = await loadMachine(created.id);
    expect(machine.state).toBe("pending");
    expect(await loadAudit(created.id)).toHaveLength(1);
  });

  test("rejects transitions from a non-owner user", async () => {
    const created = await createMachine({ name: "tenant" });

    currentUserId = otherId;
    try {
      await expectServiceError(
        transitionMachine({ machineId: created.id, to: "starting" }),
        "not_found",
      );
      await expectServiceError(
        transitionMachine({
          machineId: created.id,
          to: "starting",
          actor: { kind: "user", userId: otherId },
        }),
        "not_found",
      );
    } finally {
      currentUserId = ownerId;
    }

    const machine = await loadMachine(created.id);
    expect(machine.state).toBe("pending");
  });

  test("rejects a user actor that does not match the authenticated user", async () => {
    const created = await createMachine({ name: "actor" });

    await expectServiceError(
      transitionMachine({
        machineId: created.id,
        to: "starting",
        actor: { kind: "user", userId: otherId },
      }),
      "unauthorized",
    );
  });

  test("rejects a machine actor that does not match the machine", async () => {
    const created = await createMachine({ name: "machine-actor" });

    await expectServiceError(
      transitionMachine({
        machineId: created.id,
        to: "starting",
        actor: { kind: "machine", machineId: otherId },
      }),
      "unauthorized",
    );
  });

  test("revokes from every non-revoked state and blocks later transitions", async () => {
    const states: Array<Exclude<MachineState, "revoked">> = [
      "pending",
      "starting",
      "running",
      "stopping",
      "stopped",
      "failed",
    ];

    for (const state of states) {
      const machineId = await createInState(state);

      const revoked = await transitionMachine({
        machineId,
        to: "revoked",
        actor: runner,
      });
      expect(revoked.state).toBe("revoked");

      const machine = await loadMachine(machineId);
      expect(machine.state).toBe("revoked");
      expect(machine.revoked_at).not.toBeNull();

      const audit = await loadAudit(machineId, "machine_revoked");
      expect(audit).toHaveLength(1);
      expect(audit[0]?.metadata).toEqual({ from: state, to: "revoked" });

      await expectServiceError(
        transitionMachine({ machineId, to: "starting", actor: runner }),
        "invalid_transition",
      );
      expect((await loadMachine(machineId)).state).toBe("revoked");
    }
  });

  test("rejects unknown states and non-string runtime input", async () => {
    const created = await createMachine({ name: "input" });

    await expectServiceError(
      transitionMachine({
        machineId: created.id,
        to: "booting" as MachineState,
      }),
      "invalid_input",
    );
    await expectServiceError(createMachine({ name: "   " }), "invalid_input");
    await expectServiceError(
      createMachine({ name: 42 as unknown as string }),
      "invalid_input",
    );
    await expectServiceError(
      transitionMachine({
        machineId: 42 as unknown as string,
        to: "starting",
      }),
      "invalid_input",
    );
    await expectServiceError(
      transitionMachine({
        machineId: created.id,
        to: 42 as unknown as MachineState,
      }),
      "invalid_input",
    );
  });

  test("database functions reject non-owners, unknown states, and revoked machines", async () => {
    const created = await createMachine({ name: "direct" });

    const { error: nonOwner } = await getAdmin().rpc("transition_machine", {
      p_machine_id: created.id,
      p_owner_id: otherId,
      p_to: "starting",
      p_actor: otherId,
    });
    expect(nonOwner?.code).toBe("42501");

    const { error: unknownState } = await getAdmin().rpc("transition_machine", {
      p_machine_id: created.id,
      p_owner_id: ownerId,
      p_to: "booting",
      p_actor: ownerId,
    });
    expect(unknownState?.code).toBe("22023");

    await transitionMachine({ machineId: created.id, to: "revoked" });

    const { error: afterRevoke } = await getAdmin().rpc("transition_machine", {
      p_machine_id: created.id,
      p_owner_id: ownerId,
      p_to: "starting",
      p_actor: ownerId,
    });
    expect(afterRevoke?.code).toBe("22023");

    const { error: blankName } = await getAdmin().rpc("create_machine", {
      p_owner_id: ownerId,
      p_name: "   ",
    });
    expect(blankName?.code).toBe("22023");
  });
});
