import "server-only";
import { requireUser } from "@/lib/auth/require-user";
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

function requireValue(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new MachineServiceError("invalid_input", `${field} is required`);
  }

  return value.trim();
}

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
  actor?: MachineActor;
};

export type TransitionMachineResult = {
  state: MachineState;
};

async function resolveCaller(actor: MachineActor | undefined): Promise<{
  actor: MachineActor;
  ownerId: string | null;
}> {
  if (!actor) {
    const userId = await requireUser();
    return { actor: { kind: "user", userId }, ownerId: userId };
  }

  switch (actor.kind) {
    case "user": {
      const userId = await requireUser();
      const actorUserId = requireValue(actor.userId, "actor.userId");
      if (actorUserId !== userId) {
        throw new MachineServiceError(
          "unauthorized",
          "User actor does not match the authenticated user",
        );
      }
      return { actor: { kind: "user", userId }, ownerId: userId };
    }
    case "machine": {
      const actorMachineId = requireValue(actor.machineId, "actor.machineId");
      return {
        actor: { kind: "machine", machineId: actorMachineId },
        ownerId: null,
      };
    }
    case "system":
      return {
        actor: {
          kind: "system",
          name: requireValue(actor.name, "actor.name"),
        },
        ownerId: null,
      };
  }
}

export async function transitionMachine(
  input: TransitionMachineInput,
): Promise<TransitionMachineResult> {
  const machineId = requireValue(input?.machineId, "machineId");

  if (!isMachineState(input?.to)) {
    throw new MachineServiceError(
      "invalid_input",
      "Unknown target machine state",
    );
  }

  const caller = await resolveCaller(input.actor);

  if (caller.actor.kind === "machine" && caller.actor.machineId !== machineId) {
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

  if (caller.ownerId !== null) {
    query = query.eq("owner_id", caller.ownerId);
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
    p_actor: formatActor(caller.actor),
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
