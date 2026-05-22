"use client";

import { useState, useTransition } from "react";
import { clsx } from "clsx";
import { deleteWorkspace, leaveWorkspace } from "@/app/actions/workspace";

/**
 * Destructive-action card shown at the bottom of /dashboard/settings.
 *
 * Managers see "Delete workspace" (nukes the workspace + all synced data);
 * members see "Leave workspace" (wipes only their own devices and rollups).
 * Both paths sign the caller out and bounce them to /login.
 *
 * The delete flow requires typing the workspace name into a confirmation
 * input — the server re-verifies this, but guarding it client-side as well
 * keeps the destructive button disabled until the user has done the
 * deliberate act.
 */
export function DangerZone({
  userRole,
  workspaceName,
}: {
  userRole: string;
  workspaceName: string;
}) {
  const isManager = userRole === "manager";

  return (
    <section
      className="rounded-xl border border-danger-border bg-danger-bg p-6"
      data-testid="danger-zone"
    >
      <h2 className="text-sm font-semibold text-danger">Danger zone</h2>
      <p className="mt-1 text-sm text-label">
        {isManager
          ? "Deleting the workspace removes every member, device, and synced rollup. This cannot be undone."
          : "Leaving removes your devices and sync history from this workspace. Your account itself stays intact so you can rejoin or create a new workspace later."}
      </p>

      <div className="mt-4">
        {isManager ? (
          <DeleteWorkspaceButton workspaceName={workspaceName} />
        ) : (
          <LeaveWorkspaceButton workspaceName={workspaceName} />
        )}
      </div>
    </section>
  );
}

function DeleteWorkspaceButton({ workspaceName }: { workspaceName: string }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const canSubmit = confirm.trim() === workspaceName && !pending;

  function close() {
    if (pending) return;
    setOpen(false);
    setConfirm("");
    setError(null);
  }

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await deleteWorkspace(undefined, formData);
      // A successful action redirects server-side and never resolves with a
      // return value. Anything we see here is an error path.
      if (result?.error) setError(result.error);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-danger-border bg-danger-bg px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger-hover"
      >
        Delete workspace…
      </button>

      {open && (
        <ConfirmationModal
          title="Delete workspace"
          onClose={close}
          description={
            <>
              This will permanently remove <strong>{workspaceName}</strong>,
              every member, and all synced data. Other members will be signed
              out the next time they open the dashboard.
            </>
          }
          error={error}
        >
          <form action={submit} className="space-y-3">
            <label className="block text-xs text-label">
              Type <span className="font-mono text-label">{workspaceName}</span>{" "}
              to confirm:
            </label>
            <input
              type="text"
              name="confirm"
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
                type="submit"
                disabled={!canSubmit}
                className={clsx(
                  "rounded-lg px-4 py-2 text-sm font-medium transition-colors",
                  canSubmit
                    ? "bg-danger-solid text-heading hover:bg-danger-solid-hover"
                    : "cursor-not-allowed bg-danger-disabled text-danger-disabled-text"
                )}
              >
                {pending ? "Deleting…" : "Delete workspace"}
              </button>
            </div>
          </form>
        </ConfirmationModal>
      )}
    </>
  );
}

function LeaveWorkspaceButton({ workspaceName }: { workspaceName: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await leaveWorkspace();
      if (result?.error) setError(result.error);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-danger-border bg-danger-bg px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger-hover"
      >
        Leave workspace…
      </button>

      {open && (
        <ConfirmationModal
          title="Leave workspace"
          onClose={close}
          description={
            <>
              This removes your devices and sync history from{" "}
              <strong>{workspaceName}</strong>. Your sign-in account stays, so
              you can rejoin or create a different workspace later.
            </>
          }
          error={error}
        >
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
              disabled={pending}
              className="rounded-lg bg-danger-solid px-4 py-2 text-sm font-medium text-heading transition-colors hover:bg-danger-solid-hover disabled:opacity-50"
            >
              {pending ? "Leaving…" : "Leave workspace"}
            </button>
          </div>
        </ConfirmationModal>
      )}
    </>
  );
}

function ConfirmationModal({
  title,
  description,
  error,
  onClose,
  children,
}: {
  title: string;
  description: React.ReactNode;
  error: string | null;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-backdrop p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-md rounded-xl border border-border bg-background p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-semibold text-heading">{title}</h3>
        <p className="mt-2 text-sm text-label">{description}</p>
        {error && (
          <p className="mt-3 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
