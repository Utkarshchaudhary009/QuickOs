"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useId, useState } from "react";
import { MAX_MACHINE_NAME_LENGTH } from "@/lib/machines/limits";
import { type CreateActionState, createMachineAction } from "./actions";
import { ErrorBanner } from "./error-banner";

async function submitCreateAction(
  previousState: CreateActionState | null,
  formData: FormData,
): Promise<CreateActionState> {
  try {
    return await createMachineAction(previousState, formData);
  } catch (error) {
    unstable_rethrow(error);
    const submittedName = formData.get("name");
    return {
      error: "Something went wrong. Try again.",
      name: typeof submittedName === "string" ? submittedName : "",
    };
  }
}

export function CreateMachineForm() {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const [state, formAction, isPending] = useActionState(submitCreateAction, {
    error: null,
    name: "",
  });
  const [name, setName] = useState("");
  const [edited, setEdited] = useState(false);

  useEffect(() => {
    setName(state.name);
    setEdited(false);
  }, [state]);

  const visibleError =
    state.error != null && !edited && !isPending ? state.error : null;

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (isPending) {
          event.preventDefault();
          return;
        }
        setEdited(true);
      }}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label
            htmlFor={inputId}
            className="text-sm font-medium text-zinc-200"
          >
            Machine name
          </label>
          <input
            id={inputId}
            name="name"
            type="text"
            required
            maxLength={MAX_MACHINE_NAME_LENGTH}
            readOnly={isPending}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setEdited(true);
            }}
            aria-invalid={visibleError != null}
            aria-describedby={visibleError != null ? errorId : undefined}
            placeholder="dev-box"
            autoComplete="off"
            className="min-h-11 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-base text-zinc-50 placeholder:text-zinc-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-50 aria-invalid:border-red-500"
          />
        </div>
        <button
          type="submit"
          aria-disabled={isPending}
          onClick={(event) => {
            if (isPending) {
              event.preventDefault();
            }
          }}
          className={`min-h-11 rounded-lg px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-50 ${
            isPending
              ? "bg-zinc-700 text-zinc-200 cursor-not-allowed"
              : "bg-zinc-50 text-zinc-950 hover:bg-zinc-200"
          }`}
        >
          {isPending ? "Creating…" : "Create machine"}
        </button>
      </div>
      {visibleError != null && (
        <ErrorBanner id={errorId}>{visibleError}</ErrorBanner>
      )}
    </form>
  );
}
