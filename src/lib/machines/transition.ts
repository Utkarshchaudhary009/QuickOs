import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import {
  canTransition,
  formatActor,
  isMachineState,
  type MachineActor,
  type MachineState,
} from "./lifecycle";

const MACHINE_COLUMNS = "id, owner_id, state, revoked_at";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MachineErrorCode =
  | "invalid_input"
  | "unauthorized"
  | "not_found"
  | "invalid_transition"
  | "database_error";

type DatabaseError = {
  message: string;
  code?: string | null;
};

type MachineRow = {
  id: string;
  owner_id: string;
  state: string;
  revoked_at: string | null;
};

export class MachineServiceError extends Error {
  readonly code: MachineErrorCode;

  constructor(
    code: MachineErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "MachineServiceError";
    this.code = code;
  }
}

export function mapDatabaseError(error: DatabaseError): MachineServiceError {
  switch (error.code) {
    case "42501":
      return new MachineServiceError(
        "not_found",
        "Machine not found for this owner",
        { cause: error },
      );
    case "P0002":
      return new MachineServiceError("not_found", "Machine not found", {
        cause: error,
      });
    case "22023":
    case "23514":
      return new MachineServiceError("invalid_transition", error.message, {
        cause: error,
      });
    case "22P02":
      return new MachineServiceError("invalid_input", "Invalid machine id", {
        cause: error,
      });
    default:
      return new MachineServiceError("database_error", error.message, {
        cause: error,
      });
  }
}

export function requireValue(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new MachineServiceError("invalid_input", `${field} is required`);
  }

  return value.trim();
}

export type TransitionResult = {
  state: MachineState;
};

export type PerformTransitionOptions = {
  machineId: unknown;
  to: unknown;
  actor: MachineActor;
  ownerId: string | null;
};

export async function performTransition(
  options: PerformTransitionOptions,
): Promise<TransitionResult> {
  const machineId = requireValue(options.machineId, "machineId");

  if (!UUID_PATTERN.test(machineId)) {
    throw new MachineServiceError("invalid_input", "machineId must be a UUID");
  }

  const to = options.to;

  if (!isMachineState(to)) {
    throw new MachineServiceError(
      "invalid_input",
      "Unknown target machine state",
    );
  }

  if (
    options.actor.kind === "machine" &&
    options.actor.machineId !== machineId
  ) {
    throw new MachineServiceError(
      "unauthorized",
      "Machine actor does not match the target machine",
    );
  }

  const client = createServiceRoleClient();
  let query = client
    .from("machines")
    .select(MACHINE_COLUMNS)
    .eq("id", machineId);

  if (options.ownerId !== null) {
    query = query.eq("owner_id", options.ownerId);
  }

  const { data: machine, error: selectError } = await query.maybeSingle();

  if (selectError) {
    throw mapDatabaseError(selectError);
  }

  if (!machine) {
    throw new MachineServiceError("not_found", "Machine not found");
  }

  const row = machine as MachineRow;
  const ownerId = requireValue(row.owner_id, "machine owner");

  if (!isMachineState(row.state)) {
    throw new MachineServiceError(
      "database_error",
      "Machine has an unknown state",
    );
  }

  if (!canTransition(row.state, to)) {
    throw new MachineServiceError(
      "invalid_transition",
      `Cannot transition machine from ${row.state} to ${to}`,
    );
  }

  const { data, error: rpcError } = await client.rpc("transition_machine", {
    p_machine_id: machineId,
    p_owner_id: ownerId,
    p_to: to,
    p_actor: formatActor(options.actor),
  });

  if (rpcError) {
    throw mapDatabaseError(rpcError);
  }

  if (!isMachineState(data)) {
    throw new MachineServiceError(
      "database_error",
      "Machine transition returned an unknown state",
    );
  }

  return { state: data };
}
