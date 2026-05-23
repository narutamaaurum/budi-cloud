"use client";

import { useState, useTransition } from "react";
import { clsx } from "clsx";
import { removeMember } from "@/app/actions/workspace";

export function RemoveMemberCell({
  userId,
  displayName,
  email,
  isSelf,
}: {
  userId: string;
  displayName: string | null;
  email: string | null;
  isSelf: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [removed, setRemoved] = useState(false);

  if (isSelf || removed) return null;

  const confirmTarget = email || displayName || userId;
  const canSubmit = confirm.trim() === confirmTarget && !pending;

  function close() {
    if (pending) return;
    setOpen(false);
    setConfirm("");
    setError(null);
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await removeMember(userId);
      if (result.error) {
        setError(result.error);
      } else {
        setRemoved(true);
        close();
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-md px-2 py-0.5 text-xs font-medium text-danger transition-colors hover:bg-danger-bg"
      >
        Remove
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-backdrop p-4"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-label="Remove member"
        >
          <div
            className="w-full max-w-md rounded-xl border border-border bg-background p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-heading">
              Remove member
            </h3>
            <p className="mt-2 text-sm text-label">
              This will remove{" "}
              <strong>{displayName || email || "this user"}</strong> from the
              workspace and delete their devices and sync history. They can
              rejoin later with a new invite link.
            </p>
            {error && (
              <p className="mt-3 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="mt-4 space-y-3">
              <label className="block text-xs text-label">
                Type{" "}
                <span className="font-mono text-label">{confirmTarget}</span> to
                confirm:
              </label>
              <input
                type="text"
                autoFocus
                autoComplete="off"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                disabled={pending}
                className="w-full rounded-lg border border-border bg-code-bg px-3 py-2 font-mono text-sm text-label focus:border-danger-focus focus:outline-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={close}
                  disabled={pending}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-label hover:bg-overlay disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSubmit}
                  className={clsx(
                    "rounded-lg px-4 py-2 text-sm font-medium transition-colors",
                    canSubmit
                      ? "bg-danger-solid text-heading hover:bg-danger-solid-hover"
                      : "cursor-not-allowed bg-danger-disabled text-danger-disabled-text"
                  )}
                >
                  {pending ? "Removing…" : "Remove member"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
