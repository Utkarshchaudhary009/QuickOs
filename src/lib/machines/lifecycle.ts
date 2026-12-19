export const MACHINE_STATES = [
  "pending",
  "starting",
  "running",
  "stopping",
  "stopped",
  "failed",
  "revoked",
] as const;

export type MachineState = (typeof MACHINE_STATES)[number];

export type MachineActor =
  | { kind: "user"; userId: string }
  | { kind: "machine"; machineId: string }
  | { kind: "system"; name: string };

const ALLOWED_TRANSITIONS: Record<MachineState, readonly MachineState[]> = {
  pending: ["starting", "revoked"],
  starting: ["running", "failed", "revoked"],
  running: ["stopping", "failed", "revoked"],
  stopping: ["stopped", "failed", "revoked"],
  stopped: ["revoked"],
  failed: ["revoked"],
  revoked: [],
};

export class MachineTransitionError extends Error {
  readonly from: MachineState;
  readonly to: MachineState;

  constructor(from: MachineState, to: MachineState) {
    super(`Cannot transition machine from ${from} to ${to}`);
    this.name = "MachineTransitionError";
    this.from = from;
    this.to = to;
  }
}

export function isMachineState(value: unknown): value is MachineState {
  return (
    typeof value === "string" &&
    (MACHINE_STATES as readonly string[]).includes(value)
  );
}

export function allowedTransitions(
  from: MachineState,
): readonly MachineState[] {
  return ALLOWED_TRANSITIONS[from];
}

export function canTransition(from: MachineState, to: MachineState): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: MachineState, to: MachineState): void {
  if (!canTransition(from, to)) {
    throw new MachineTransitionError(from, to);
  }
}

export function formatActor(actor: MachineActor): string {
  switch (actor.kind) {
    case "user":
      return actor.userId;
    case "machine":
      return `machine:${actor.machineId}`;
    case "system":
      return `system:${actor.name}`;
  }
}
