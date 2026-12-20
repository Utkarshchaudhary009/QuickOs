import "server-only";
import { requireUser } from "@/lib/auth/require-user";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { MachineState } from "./lifecycle";
import { MAX_MACHINE_NAME_LENGTH } from "./limits";
import {
  MachineServiceError,
  mapDatabaseError,
  performTransition,
  requireValue,
  type TransitionResult,
} from "./transition";

export { MAX_MACHINE_NAME_LENGTH } from "./limits";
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

  if (name.length > MAX_MACHINE_NAME_LENGTH) {
    throw new MachineServiceError(
      "invalid_input",
      `name must be ${MAX_MACHINE_NAME_LENGTH} characters or fewer`,
    );
  }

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

export type MachineSummary = {
  id: string;
  name: string;
  state: MachineState;
  revoked_at: string | null;
  updated_at: string;
};

export async function listMachines(): Promise<MachineSummary[]> {
  const ownerId = await requireUser();
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("machines")
    .select("id, name, state, revoked_at, updated_at")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data ?? [];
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
