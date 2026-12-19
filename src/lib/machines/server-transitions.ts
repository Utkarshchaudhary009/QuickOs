import "server-only";
import type { MachineState } from "./lifecycle";
import {
  performTransition,
  requireValue,
  type TransitionResult,
} from "./transition";

export type SystemTransitionInput = {
  machineId: string;
  to: MachineState;
  systemName: string;
};

export async function transitionMachineAsSystem(
  input: SystemTransitionInput,
): Promise<TransitionResult> {
  const systemName = requireValue(input?.systemName, "systemName");
  const machineId = requireValue(input?.machineId, "machineId");

  return performTransition({
    machineId,
    to: input?.to,
    actor: { kind: "system", name: systemName },
    ownerId: null,
  });
}

export type MachineTransitionInput = {
  machineId: string;
  to: MachineState;
};

export async function transitionMachineAsMachine(
  input: MachineTransitionInput,
): Promise<TransitionResult> {
  const machineId = requireValue(input?.machineId, "machineId");

  return performTransition({
    machineId,
    to: input?.to,
    actor: { kind: "machine", machineId },
    ownerId: null,
  });
}
