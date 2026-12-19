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

function mapDatabaseError(error: DatabaseError): MachineServiceError {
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
    default:
      return new MachineServiceError("database_error", error.message, {
        cause: error,
      });
  }
}

function requireValue(value: string, field: string): string {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    throw new MachineServiceError("invalid_input", `${field} is required`);
  }

  return trimmed;
}

function resolveActor(
  actor: MachineActor,
  ownerId: string,
  machineId: string,
): MachineActor {
  switch (actor.kind) {
    case "user": {
      const userId = requireValue(actor.userId, "actor.userId");
      if (userId !== ownerId) {
        throw new MachineServiceError(
          "unauthorized",
          "User actor does not own this machine",
        );
      }
      return { kind: "user", userId };
    }
    case "machine": {
      const machineActorId = requireValue(actor.machineId, "actor.machineId");
      if (machineActorId !== machineId) {
        throw new MachineServiceError(
          "unauthorized",
          "Machine actor does not match the target machine",
        );
      }
      return { kind: "machine", machineId };
    }
    case "system":
      return {
        kind: "system",
        name: requireValue(actor.name, "actor.name"),
      };
  }
}

export type CreateMachineInput = {
  ownerId: string;
  name: string;
};

export type CreateMachineResult = {
  id: string;
  state: "pending";
};

export async function createMachine(
  input: CreateMachineInput,
): Promise<CreateMachineResult> {
  const ownerId = requireValue(input.ownerId, "ownerId");
  const name = requireValue(input.name, "name");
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
  ownerId: string;
  to: MachineState;
  actor?: MachineActor;
};

export type TransitionMachineResult = {
  state: MachineState;
};

export async function transitionMachine(
  input: TransitionMachineInput,
): Promise<TransitionMachineResult> {
  const machineId = requireValue(input.machineId, "machineId");
  const ownerId = requireValue(input.ownerId, "ownerId");

  if (!isMachineState(input.to)) {
    throw new MachineServiceError(
      "invalid_input",
      "Unknown target machine state",
    );
  }

  const actor = resolveActor(
    input.actor ?? { kind: "user", userId: ownerId },
    ownerId,
    machineId,
  );
  const client = createServiceRoleClient();

  const { data: machine, error: selectError } = await client
    .from("machines")
    .select(MACHINE_COLUMNS)
    .eq("id", machineId)
    .eq("owner_id", ownerId)
    .maybeSingle();

  if (selectError) {
    throw mapDatabaseError(selectError);
  }

  if (!machine) {
    throw new MachineServiceError("not_found", "Machine not found");
  }

  const row = machine as MachineRow;

  if (!isMachineState(row.state)) {
    throw new MachineServiceError(
      "database_error",
      "Machine has an unknown state",
    );
  }

  if (!canTransition(row.state, input.to)) {
    throw new MachineServiceError(
      "invalid_transition",
      `Cannot transition machine from ${row.state} to ${input.to}`,
    );
  }

  const { data, error: rpcError } = await client.rpc("transition_machine", {
    p_machine_id: machineId,
    p_owner_id: ownerId,
    p_to: input.to,
    p_actor: formatActor(actor),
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
