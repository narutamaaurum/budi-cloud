"use client";

import { useState, useTransition } from "react";
import { renameWorkspace } from "@/app/actions/workspace";

export function WorkspaceName({
  name,
  canEdit,
}: {
  name: string;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function cancel() {
    setValue(name);
    setEditing(false);
    setError(null);
  }

  function save() {
    if (value.trim() === name) {
      setEditing(false);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await renameWorkspace(value);
      if (result?.error) {
        setError(result.error);
      } else {
        setEditing(false);
      }
    });
  }

  if (!canEdit || !editing) {
    return (
      <div className="flex items-center justify-between">
        <dt className="text-label">Name</dt>
        <dd className="flex items-center gap-2 text-label">
          <span>{name}</span>
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-xs text-muted transition-colors hover:text-label"
            >
              Edit
            </button>
          )}
        </dd>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <dt className="text-label">Name</dt>
        <dd className="flex items-center gap-2">
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") cancel();
            }}
            disabled={pending}
            autoFocus
            maxLength={50}
            className="w-48 rounded-lg border border-border bg-code-bg px-2 py-1 text-sm text-label focus:border-link focus:outline-none"
          />
          <button
            type="button"
            onClick={save}
            disabled={pending || !value.trim()}
            className="rounded-lg bg-overlay-hover px-3 py-1 text-xs font-medium text-label transition-colors hover:bg-overlay disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            onClick={cancel}
            disabled={pending}
            className="text-xs text-muted transition-colors hover:text-label disabled:opacity-50"
          >
            Cancel
          </button>
        </dd>
      </div>
      {error && <p className="text-right text-xs text-danger">{error}</p>}
    </div>
  );
}
