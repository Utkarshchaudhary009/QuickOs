import "server-only";
import { requireUser } from "@/lib/auth/require-user";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { MachineState } from "./lifecycle";
import {
  MachineServiceError,
  mapDatabaseError,
  performTransition,
  requireValue,
  type TransitionResult,
} from "./transition";

export type { MachineErrorCode } from "./transition";
export { MachineServiceError } from "./transition";

export type CreateMachineInput = {
  name: string;
};

export type CreateMachineResult = {
  id: string;
  state: "pending";
};

export async function createMachine(
  input: CreateMachineInput,
): Promise<CreateMachineResult> {
  const ownerId = await requireUser();
  const name = requireValue(input?.name, "name");
  const client = createServiceRoleClient();

  const { data, error } = await client.rpc("create_machine", {
    p_owner_id: ownerId,
    p_name: name,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  if (typeof data !== "string" || data.length === 0) {
    throw new MachineServiceError(
      "database_error",
      "Machine creation returned no id",
    );
  }

  return { id: data, state: "pending" };
}

export type TransitionMachineInput = {
  machineId: string;
  to: MachineState;
};

export async function transitionMachine(
  input: TransitionMachineInput,
): Promise<TransitionResult> {
  const userId = await requireUser();

  return performTransition({
    machineId: input?.machineId,
    to: input?.to,
    actor: { kind: "user", userId },
    ownerId: userId,
  });
}
