import { unstable_rethrow } from "next/navigation";
import {
  type CreateActionState,
  createMachineAction,
  type RevokeActionState,
  revokeMachineAction,
} from "./actions";

export async function submitCreateAction(
  previousState: CreateActionState | null,
  formData: FormData,
): Promise<CreateActionState> {
  try {
    return await createMachineAction(previousState, formData);
  } catch (error) {
    unstable_rethrow(error);
    const submittedName = formData.get("name");
    console.error("Machine action failed", error);
    return {
      error: "Something went wrong. Try again.",
      name: typeof submittedName === "string" ? submittedName : "",
    };
  }
}

export async function submitRevokeAction(
  previousState: RevokeActionState | null,
  formData: FormData,
): Promise<RevokeActionState> {
  try {
    return await revokeMachineAction(previousState, formData);
  } catch (error) {
    unstable_rethrow(error);
    console.error("Machine action failed", error);
    return { error: "Something went wrong. Try again." };
  }
}
