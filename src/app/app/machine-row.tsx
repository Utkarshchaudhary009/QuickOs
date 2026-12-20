"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { type RevokeActionState, revokeMachineAction } from "./actions";
import { ErrorBanner } from "./error-banner";

async function submitRevokeAction(
  previousState: RevokeActionState | null,
  formData: FormData,
): Promise<RevokeActionState> {
  try {
    return await revokeMachineAction(previousState, formData);
  } catch (error) {
    unstable_rethrow(error);
    return { error: "Something went wrong. Try again." };
  }
}

type MachineRowProps = {
  machine: {
    id: string;
    name: string;
    state: string;
    revoked_at: string | null;
    updated_at: string;
  };
};

const REVOKED = "revoked";

function formatTimestamp(value: string | null, useLocalTime: boolean): string {
  if (value === null) {
    return "—";
  }

  const date = new Date(value);

  if (!useLocalTime) {
    const formatted = date.toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    });

    return `${formatted} UTC`;
  }

  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function MachineRow({ machine }: MachineRowProps) {
  const articleRef = useRef<HTMLElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wasRevoked = useRef(machine.state === REVOKED);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [useLocalTime, setUseLocalTime] = useState(false);
  const [state, formAction, isPending] = useActionState(submitRevokeAction, {
    error: null,
  });
  const revoked = machine.state === REVOKED;

  useEffect(() => {
    setUseLocalTime(true);
  }, []);

  useEffect(() => {
    if (revoked || state.error != null) {
      setDialogOpen(false);
    }
  }, [revoked, state]);

  useEffect(() => {
    if (revoked && !wasRevoked.current) {
      articleRef.current?.focus();
    }
    wasRevoked.current = revoked;
  }, [revoked]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (dialogOpen && !dialog.open) {
      dialog.showModal();
    } else if (!dialogOpen && dialog.open) {
      dialog.close();
    }
  }, [dialogOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (dialogOpen && isPending) {
      dialog.setAttribute("closedby", "none");
    } else {
      dialog.removeAttribute("closedby");
    }
  }, [dialogOpen, isPending]);

  useEffect(() => {
    if (!dialogOpen || !isPending) {
      return;
    }

    const blockEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener("keydown", blockEscape, true);
    return () => document.removeEventListener("keydown", blockEscape, true);
  }, [dialogOpen, isPending]);

  const closeDialog = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
    setDialogOpen(false);
  };

  return (
    <article
      ref={articleRef}
      tabIndex={-1}
      className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 sm:p-4 flex flex-col gap-3 min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-50"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <span className="min-w-0 break-words [overflow-wrap:anywhere] font-medium text-zinc-100">
            {machine.name}
          </span>
          <span
            className={`w-fit shrink-0 rounded-full border px-2 py-0.5 text-xs font-mono capitalize ${
              revoked
                ? "border-red-800 bg-red-950/50 text-red-300"
                : "border-zinc-700 bg-zinc-800 text-zinc-300"
            }`}
          >
            {machine.state}
          </span>
          {revoked && (
            <span className="min-w-0 break-words text-xs font-mono text-red-400">
              revoked at{" "}
              <time dateTime={machine.revoked_at ?? undefined}>
                {formatTimestamp(machine.revoked_at, useLocalTime)}
              </time>
            </span>
          )}
        </div>
        <div className="flex shrink-0 flex-col sm:flex-row sm:items-center gap-3">
          <time dateTime={machine.updated_at} className="text-xs text-zinc-400">
            Updated {formatTimestamp(machine.updated_at, useLocalTime)}
          </time>
          {!revoked ? (
            <>
              <button
                type="button"
                aria-label={`Revoke ${machine.name}`}
                onClick={() => setDialogOpen(true)}
                disabled={isPending}
                className="min-h-11 w-full sm:w-auto rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm text-zinc-50 hover:bg-zinc-700 disabled:bg-zinc-700 disabled:text-zinc-200 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-50"
              >
                Revoke
              </button>
              <dialog
                ref={dialogRef}
                aria-labelledby={`revoke-title-${machine.id}`}
                aria-describedby={`revoke-desc-${machine.id}`}
                onClose={() => setDialogOpen(false)}
                onCancel={(event) => {
                  if (isPending) {
                    event.preventDefault();
                  } else {
                    setDialogOpen(false);
                  }
                }}
                className="m-auto w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-zinc-700 bg-zinc-900 p-0 text-zinc-50 backdrop:bg-black/70"
              >
                <div className="relative p-5">
                  <form
                    action={formAction}
                    onSubmit={(event) => {
                      if (isPending) {
                        event.preventDefault();
                      }
                    }}
                  >
                    <input type="hidden" name="machineId" value={machine.id} />
                    <h3
                      id={`revoke-title-${machine.id}`}
                      className="break-words [overflow-wrap:anywhere] pr-12 text-base font-semibold"
                    >
                      Revoke "{machine.name}"?
                    </h3>
                    <p
                      id={`revoke-desc-${machine.id}`}
                      className="mt-2 text-sm text-zinc-300"
                    >
                      This kills the machine immediately and cannot be undone.
                    </p>
                    <footer className="mt-4 flex flex-col sm:flex-row sm:justify-end gap-3">
                      <button
                        type="button"
                        aria-disabled={isPending}
                        onClick={() => {
                          if (!isPending) {
                            closeDialog();
                          }
                        }}
                        className={`min-h-11 w-full sm:w-auto rounded-lg border border-zinc-700 px-4 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-50 ${
                          isPending
                            ? "bg-zinc-700 text-zinc-200 cursor-not-allowed"
                            : "bg-zinc-800 text-zinc-50 hover:bg-zinc-700"
                        }`}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        aria-disabled={isPending}
                        onClick={(event) => {
                          if (isPending) {
                            event.preventDefault();
                          }
                        }}
                        className={`min-h-11 w-full sm:w-auto rounded-lg border border-red-700 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-50 ${
                          isPending
                            ? "bg-zinc-700 text-zinc-200 cursor-not-allowed"
                            : "bg-red-900/40 text-red-100 hover:bg-red-900/70"
                        }`}
                      >
                        {isPending ? "Revoking…" : "Revoke machine"}
                      </button>
                    </footer>
                  </form>
                  <button
                    type="button"
                    aria-label="Close dialog"
                    aria-disabled={isPending}
                    onClick={() => {
                      if (!isPending) {
                        closeDialog();
                      }
                    }}
                    className={`absolute top-2 right-2 flex h-11 w-11 items-center justify-center rounded-lg text-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-50 ${
                      isPending
                        ? "text-zinc-300 cursor-not-allowed"
                        : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                    }`}
                  >
                    ×
                  </button>
                </div>
              </dialog>
            </>
          ) : null}
        </div>
      </div>
      {state.error != null && <ErrorBanner>{state.error}</ErrorBanner>}
    </article>
  );
}
