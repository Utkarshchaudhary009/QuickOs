import { beforeEach, describe, expect, mock, test } from "bun:test";

const rows = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "dev-box",
    state: "pending" as const,
    revoked_at: null,
    updated_at: "2026-12-19T12:30:00.000Z",
  },
];

const order = mock(async () => ({ data: rows, error: null }) as unknown);
const eq = mock((_column: string, _value: string) => ({ order }));
const select = mock((_columns: string) => ({ eq }));
const from = mock((_table: string) => ({ select }));
const rpc = mock(
  async (_fn: string, _args: Record<string, unknown>) =>
    ({
      data: null,
      error: null,
    }) as {
      data: string | null;
      error: { message: string; code?: string } | null;
    },
);
const requireUser = mock(async () => "user_owner");

mock.module("server-only", () => ({}));
mock.module("@/lib/auth/require-user", () => ({ requireUser }));
mock.module("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({ from, rpc }),
}));

const {
  createMachine,
  listMachines,
  MachineServiceError,
  MAX_MACHINE_NAME_LENGTH,
} = await import("./service");

beforeEach(() => {
  requireUser.mockClear();
  from.mockClear();
  select.mockClear();
  eq.mockClear();
  order.mockClear();
  rpc.mockClear();
  order.mockImplementation(async () => ({ data: rows, error: null }));
  rpc.mockImplementation(async () => ({ data: null, error: null }));
});

describe("listMachines", () => {
  test("lists only the signed-in owner's machines, newest first", async () => {
    const machines = await listMachines();

    expect(requireUser).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("machines");
    expect(select).toHaveBeenCalledWith(
      "id, name, state, revoked_at, updated_at",
    );
    expect(eq).toHaveBeenCalledWith("owner_id", "user_owner");
    expect(order).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(machines).toEqual(rows);
  });

  test("returns an empty list when there are no rows", async () => {
    order.mockImplementationOnce(async () => ({ data: null, error: null }));

    await expect(listMachines()).resolves.toEqual([]);
  });

  test("maps database failures to a service error", async () => {
    order.mockImplementationOnce(async () => ({
      data: null,
      error: { message: "boom", code: "42501" },
    }));

    const rejection = listMachines();
    await expect(rejection).rejects.toBeInstanceOf(MachineServiceError);
    await expect(rejection).rejects.toMatchObject({
      code: "not_found",
      message: "Machine not found for this owner",
    });
  });

  test("propagates unauthenticated requests without querying", async () => {
    requireUser.mockImplementationOnce(async () => {
      throw new Error("Unauthorized");
    });

    await expect(listMachines()).rejects.toThrow("Unauthorized");
    expect(from).not.toHaveBeenCalled();
  });
});

describe("createMachine", () => {
  test("creates a trimmed pending machine for the signed-in owner", async () => {
    rpc.mockImplementationOnce(async () => ({
      data: "33333333-3333-4333-8333-333333333333",
      error: null,
    }));

    const created = await createMachine({ name: "  dev-box  " });

    expect(created).toEqual({
      id: "33333333-3333-4333-8333-333333333333",
      state: "pending",
    });
    expect(rpc).toHaveBeenCalledWith("create_machine", {
      p_owner_id: "user_owner",
      p_name: "dev-box",
    });
  });

  test("rejects names over the shared length limit before querying", async () => {
    let caught: unknown;
    try {
      await createMachine({ name: "x".repeat(MAX_MACHINE_NAME_LENGTH + 1) });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(MachineServiceError);
    expect((caught as InstanceType<typeof MachineServiceError>).code).toBe(
      "invalid_input",
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  test("maps RPC failures to a service error", async () => {
    rpc.mockImplementationOnce(async () => ({
      data: null,
      error: { message: "permission denied", code: "42501" },
    }));

    let caught: unknown;
    try {
      await createMachine({ name: "dev-box" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(MachineServiceError);
    expect((caught as InstanceType<typeof MachineServiceError>).code).toBe(
      "not_found",
    );
  });

  test("rejects a successful RPC that returns no id", async () => {
    rpc.mockImplementationOnce(async () => ({ data: null, error: null }));

    let caught: unknown;
    try {
      await createMachine({ name: "dev-box" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(MachineServiceError);
    expect((caught as InstanceType<typeof MachineServiceError>).code).toBe(
      "database_error",
    );
  });

  test("accepts a name at the shared length limit", async () => {
    rpc.mockImplementationOnce(async () => ({
      data: "44444444-4444-4444-8444-444444444444",
      error: null,
    }));

    const name = "x".repeat(MAX_MACHINE_NAME_LENGTH);
    const created = await createMachine({ name });

    expect(created.state).toBe("pending");
    expect(rpc).toHaveBeenCalledWith("create_machine", {
      p_owner_id: "user_owner",
      p_name: name,
    });
  });
});
