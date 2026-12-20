"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { MAX_MACHINE_NAME_LENGTH } from "@/lib/machines/limits";
import {
  createMachine,
  MachineServiceError,
  transitionMachine,
} from "@/lib/machines/service";

export type CreateActionState = {
  error: string | null;
  name: string;
};

export type RevokeActionState = {
  error: string | null;
};

function userFacingMessage(error: unknown): string {
  if (error instanceof MachineServiceError) {
    switch (error.code) {
      case "unauthorized":
        return "You don't have permission to do that.";
      case "not_found":
        return "Machine not found or you don't have access to it.";
      case "invalid_transition":
        return "This machine is already revoked and can't be changed.";
      case "invalid_input":
        return "Please check your input and try again.";
      case "database_error":
        console.error("Machine action failed", error);
        return "Something went wrong. Try again.";
    }
  }

  console.error("Machine action failed", error);
  return "Something went wrong. Try again.";
}

function createErrorMessage(error: unknown, submittedName: string): string {
  if (error instanceof MachineServiceError && error.code === "invalid_input") {
    return submittedName.trim().length === 0
      ? "Enter a machine name."
      : `Use ${MAX_MACHINE_NAME_LENGTH} characters or fewer.`;
  }

  return userFacingMessage(error);
}

export async function createMachineAction(
  _prevState: CreateActionState | null,
  formData: FormData,
): Promise<CreateActionState> {
  const name = formData.get("name");
  const submittedName = typeof name === "string" ? name : "";

  try {
    await createMachine({ name: submittedName });
  } catch (error) {
    unstable_rethrow(error);
    return {
      error: createErrorMessage(error, submittedName),
      name: submittedName,
    };
  }

  revalidatePath("/app");

  return { error: null, name: "" };
}

export async function revokeMachineAction(
  _prevState: RevokeActionState | null,
  formData: FormData,
): Promise<RevokeActionState> {
  const machineId = formData.get("machineId");

  try {
    await transitionMachine({
      machineId: typeof machineId === "string" ? machineId : "",
      to: "revoked",
    });
  } catch (error) {
    unstable_rethrow(error);
    if (
      error instanceof MachineServiceError &&
      (error.code === "invalid_transition" || error.code === "not_found")
    ) {
      revalidatePath("/app");
    }
    return { error: userFacingMessage(error) };
  }

  revalidatePath("/app");

  return { error: null };
}
