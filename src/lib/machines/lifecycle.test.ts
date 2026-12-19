import { expect, test } from "bun:test";
import {
  allowedTransitions,
  assertTransition,
  canTransition,
  formatActor,
  isMachineState,
  MACHINE_STATES,
  type MachineState,
  MachineTransitionError,
} from "./lifecycle";

const EXPECTED: Record<MachineState, readonly MachineState[]> = {
  pending: ["starting", "revoked"],
  starting: ["running", "failed", "revoked"],
  running: ["stopping", "failed", "revoked"],
  stopping: ["stopped", "failed", "revoked"],
  stopped: ["revoked"],
  failed: ["revoked"],
  revoked: [],
};

for (const from of MACHINE_STATES) {
  const allowed = EXPECTED[from];

  test(`allowed transitions from ${from} are stable`, () => {
    expect(allowedTransitions(from)).toEqual(allowed);
  });

  for (const to of MACHINE_STATES) {
    const expected = allowed.includes(to);

    test(`${from} -> ${to} is ${expected ? "allowed" : "denied"}`, () => {
      expect(canTransition(from, to)).toBe(expected);

      if (expected) {
        expect(() => assertTransition(from, to)).not.toThrow();
      } else {
        expect(() => assertTransition(from, to)).toThrow(
          MachineTransitionError,
        );
        try {
          assertTransition(from, to);
        } catch (error) {
          expect(error).toBeInstanceOf(MachineTransitionError);
          expect((error as MachineTransitionError).from).toBe(from);
          expect((error as MachineTransitionError).to).toBe(to);
        }
      }
    });
  }
}

test("isMachineState recognizes every state", () => {
  for (const state of MACHINE_STATES) {
    expect(isMachineState(state)).toBe(true);
  }
});

test("isMachineState rejects unknown values", () => {
  expect(isMachineState("booting")).toBe(false);
  expect(isMachineState("")).toBe(false);
  expect(isMachineState(null)).toBe(false);
  expect(isMachineState(42)).toBe(false);
});

test("formatActor renders user, machine, and system actors", () => {
  expect(formatActor({ kind: "user", userId: "user_123" })).toBe("user_123");
  expect(
    formatActor({
      kind: "machine",
      machineId: "11111111-1111-1111-1111-111111111111",
    }),
  ).toBe("machine:11111111-1111-1111-1111-111111111111");
  expect(formatActor({ kind: "system", name: "runner" })).toBe("system:runner");
});
