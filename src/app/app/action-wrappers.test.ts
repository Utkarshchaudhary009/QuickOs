import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";

const createMachineAction = mock(
  async (_previous: unknown, _formData: FormData) => ({
    error: null as string | null,
    name: "",
  }),
);
const revokeMachineAction = mock(
  async (_previous: unknown, _formData: FormData) => ({
    error: null as string | null,
  }),
);

mock.module("./actions", () => ({
  createMachineAction,
  revokeMachineAction,
}));

const { submitCreateAction, submitRevokeAction } = await import(
  "./action-wrappers"
);

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    data.set(key, value);
  }
  return data;
}

function redirectError(): Error {
  return Object.assign(new Error("NEXT_REDIRECT"), {
    digest: "NEXT_REDIRECT;replace;/sign-in;307;",
  });
}

const errorLog = spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  createMachineAction.mockClear();
  revokeMachineAction.mockClear();
  errorLog.mockClear();
});

describe("submitCreateAction", () => {
  test("delegates to the server action with the submitted data", async () => {
    const data = formData({ name: "dev-box" });
    createMachineAction.mockImplementationOnce(async () => ({
      error: null,
      name: "",
    }));

    await expect(submitCreateAction(null, data)).resolves.toEqual({
      error: null,
      name: "",
    });
    expect(createMachineAction).toHaveBeenCalledWith(null, data);
  });

  test("maps a rejected request to an inline error and keeps the name", async () => {
    createMachineAction.mockImplementationOnce(async () => {
      throw new Error("network down");
    });

    await expect(
      submitCreateAction(null, formData({ name: "offline-name" })),
    ).resolves.toEqual({
      error: "Something went wrong. Try again.",
      name: "offline-name",
    });
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  test("uses an empty name when the rejected form value is not a string", async () => {
    createMachineAction.mockImplementationOnce(async () => {
      throw new Error("network down");
    });
    const data = new FormData();
    data.set("name", new File(["x"], "name.txt"));

    await expect(submitCreateAction(null, data)).resolves.toEqual({
      error: "Something went wrong. Try again.",
      name: "",
    });
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  test("rethrows Next redirect errors", async () => {
    const error = redirectError();
    createMachineAction.mockImplementationOnce(async () => {
      throw error;
    });

    await expect(
      submitCreateAction(null, formData({ name: "dev-box" })),
    ).rejects.toBe(error);
  });
});

describe("submitRevokeAction", () => {
  test("delegates to the server action with the submitted data", async () => {
    const data = formData({ machineId: "m-1" });
    revokeMachineAction.mockImplementationOnce(async () => ({ error: null }));

    await expect(submitRevokeAction(null, data)).resolves.toEqual({
      error: null,
    });
    expect(revokeMachineAction).toHaveBeenCalledWith(null, data);
  });

  test("maps a rejected request to an inline error", async () => {
    revokeMachineAction.mockImplementationOnce(async () => {
      throw new Error("network down");
    });

    await expect(
      submitRevokeAction(null, formData({ machineId: "m-1" })),
    ).resolves.toEqual({ error: "Something went wrong. Try again." });
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  test("rethrows Next redirect errors", async () => {
    const error = redirectError();
    revokeMachineAction.mockImplementationOnce(async () => {
      throw error;
    });

    await expect(
      submitRevokeAction(null, formData({ machineId: "m-1" })),
    ).rejects.toBe(error);
  });
});
