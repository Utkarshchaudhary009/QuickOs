import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";

class FakeMachineServiceError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const createMachine = mock(async (_input: { name: string }) => ({
  id: "m-1",
  state: "pending" as const,
}));
const transitionMachine = mock(
  async (_input: { machineId: string; to: string }) => ({
    id: "m-1",
    state: "revoked",
  }),
);
const revalidatePath = mock((_path: string) => {});
const errorLog = spyOn(console, "error").mockImplementation(() => {});

mock.module("@/lib/machines/service", () => ({
  MachineServiceError: FakeMachineServiceError,
  createMachine,
  transitionMachine,
}));
mock.module("next/cache", () => ({ revalidatePath }));

const { createMachineAction, revokeMachineAction } = await import("./actions");

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    data.set(key, value);
  }
  return data;
}

beforeEach(() => {
  createMachine.mockClear();
  transitionMachine.mockClear();
  revalidatePath.mockClear();
  errorLog.mockClear();
});

describe("createMachineAction", () => {
  test("creates a machine and refreshes the protected page", async () => {
    const result = await createMachineAction(
      null,
      formData({ name: "dev-box" }),
    );

    expect(result).toEqual({ error: null, name: "" });
    expect(createMachine).toHaveBeenCalledTimes(1);
    expect(createMachine).toHaveBeenCalledWith({ name: "dev-box" });
    expect(revalidatePath).toHaveBeenCalledWith("/app");
  });

  test("maps a missing name to the empty-name error", async () => {
    createMachine.mockImplementationOnce(async () => {
      throw new FakeMachineServiceError("invalid_input", "name is required");
    });

    const result = await createMachineAction(null, formData({}));

    expect(result).toEqual({ error: "Enter a machine name.", name: "" });
    expect(createMachine).toHaveBeenCalledWith({ name: "" });
  });

  test("treats a non-string name field as empty", async () => {
    createMachine.mockImplementationOnce(async () => {
      throw new FakeMachineServiceError("invalid_input", "name is required");
    });
    const data = new FormData();
    data.set("name", new File(["x"], "name.txt"));

    const result = await createMachineAction(null, data);

    expect(result).toEqual({ error: "Enter a machine name.", name: "" });
    expect(createMachine).toHaveBeenCalledWith({ name: "" });
  });

  test("maps known service errors to user-facing copy", async () => {
    const cases: Array<[string, string]> = [
      ["unauthorized", "You don't have permission to do that."],
      ["not_found", "Machine not found or you don't have access to it."],
      [
        "invalid_transition",
        "This machine is already revoked and can't be changed.",
      ],
      ["invalid_input", "Use 120 characters or fewer."],
      ["database_error", "Something went wrong. Try again."],
    ];

    for (const [code, message] of cases) {
      createMachine.mockImplementationOnce(async () => {
        throw new FakeMachineServiceError(code, "boom");
      });

      const result = await createMachineAction(
        null,
        formData({ name: "dev-box" }),
      );

      expect(result).toEqual({ error: message, name: "dev-box" });
      expect(revalidatePath).not.toHaveBeenCalled();
    }
  });

  test("asks for a name when the submitted name is blank", async () => {
    createMachine.mockImplementationOnce(async () => {
      throw new FakeMachineServiceError("invalid_input", "name is required");
    });

    const result = await createMachineAction(null, formData({ name: "   " }));

    expect(result).toEqual({ error: "Enter a machine name.", name: "   " });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("rethrows Next redirect errors instead of showing an action error", async () => {
    const redirectError = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/sign-in;307;",
    });
    createMachine.mockImplementationOnce(async () => {
      throw redirectError;
    });

    await expect(
      createMachineAction(null, formData({ name: "dev-box" })),
    ).rejects.toBe(redirectError);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("hides unexpected errors behind generic copy and keeps the input", async () => {
    createMachine.mockImplementationOnce(async () => {
      throw new Error("connection reset");
    });

    const result = await createMachineAction(
      null,
      formData({ name: "dev-box" }),
    );

    expect(result).toEqual({
      error: "Something went wrong. Try again.",
      name: "dev-box",
    });
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("revokeMachineAction", () => {
  test("requests a revoke transition for the machine", async () => {
    const result = await revokeMachineAction(
      null,
      formData({ machineId: "11111111-1111-4111-8111-111111111111" }),
    );

    expect(result).toEqual({ error: null });
    expect(transitionMachine).toHaveBeenCalledTimes(1);
    expect(transitionMachine).toHaveBeenCalledWith({
      machineId: "11111111-1111-4111-8111-111111111111",
      to: "revoked",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/app");
  });

  test("passes an empty id when the field is missing", async () => {
    await revokeMachineAction(null, formData({}));

    expect(transitionMachine).toHaveBeenCalledWith({
      machineId: "",
      to: "revoked",
    });
  });

  test("treats a non-string machine id field as empty", async () => {
    const data = new FormData();
    data.set("machineId", new File(["x"], "machine.txt"));

    await revokeMachineAction(null, data);

    expect(transitionMachine).toHaveBeenCalledWith({
      machineId: "",
      to: "revoked",
    });
  });

  test("rethrows Next redirect errors instead of showing an action error", async () => {
    const redirectError = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/sign-in;307;",
    });
    transitionMachine.mockImplementationOnce(async () => {
      throw redirectError;
    });

    await expect(
      revokeMachineAction(
        null,
        formData({ machineId: "11111111-1111-4111-8111-111111111111" }),
      ),
    ).rejects.toBe(redirectError);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("refreshes the list when the machine is missing or already revoked", async () => {
    transitionMachine.mockImplementationOnce(async () => {
      throw new FakeMachineServiceError("not_found", "missing");
    });

    const notFound = await revokeMachineAction(
      null,
      formData({ machineId: "someone-elses-machine" }),
    );
    expect(notFound).toEqual({
      error: "Machine not found or you don't have access to it.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/app");

    transitionMachine.mockImplementationOnce(async () => {
      throw new FakeMachineServiceError("invalid_transition", "revoked");
    });

    const invalid = await revokeMachineAction(
      null,
      formData({ machineId: "already-revoked" }),
    );
    expect(invalid).toEqual({
      error: "This machine is already revoked and can't be changed.",
    });
    expect(revalidatePath).toHaveBeenCalledTimes(2);
  });

  test("returns an error banner and skips refresh on unexpected failures", async () => {
    transitionMachine.mockImplementationOnce(async () => {
      throw new FakeMachineServiceError("database_error", "boom");
    });

    const result = await revokeMachineAction(
      null,
      formData({ machineId: "machine-id" }),
    );

    expect(result).toEqual({ error: "Something went wrong. Try again." });
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
