"use client";

import { useState, useTransition } from "react";
import { clsx } from "clsx";
import { deviceLabel } from "@/lib/format";
import {
  deleteDevice,
  renameDevice,
  mergeDevices,
} from "@/app/actions/devices";
import type { ManagedDevice, DeviceStatus } from "@/lib/dal";

const STATUS_STYLES: Record<DeviceStatus, string> = {
  active: "bg-chart-positive/15 text-chart-positive",
  stale: "bg-chart-warning/15 text-chart-warning",
  never_synced: "bg-overlay text-muted",
};
const STATUS_LABELS: Record<DeviceStatus, string> = {
  active: "Active",
  stale: "Stale",
  never_synced: "Never synced",
};

export function DeviceManagement({
  devices: initialDevices,
  userRole,
}: {
  devices: ManagedDevice[];
  userRole: string;
}) {
  const [devices, setDevices] = useState(initialDevices);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [mergeMode, setMergeMode] = useState(false);
  const [mergeSelected, setMergeSelected] = useState<Set<string>>(new Set());
  const [mergeTarget, setMergeTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isManager = userRole === "manager";

  function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renaming) return;
    const deviceId = renaming;
    setError(null);
    startTransition(async () => {
      const result = await renameDevice(deviceId, renameValue);
      if (result.error) {
        setError(result.error);
      } else {
        setDevices((prev) =>
          prev.map((d) =>
            d.id === deviceId ? { ...d, label: renameValue.trim() } : d
          )
        );
        setRenaming(null);
      }
    });
  }

  function handleDelete() {
    if (!deleting) return;
    const deviceId = deleting;
    setError(null);
    startTransition(async () => {
      const result = await deleteDevice(deviceId);
      if (result.error) {
        setError(result.error);
      } else {
        setDevices((prev) => prev.filter((d) => d.id !== deviceId));
        setDeleting(null);
      }
    });
  }

  function handleMerge() {
    if (!mergeTarget || mergeSelected.size < 2) return;
    const sourceIds = Array.from(mergeSelected).filter(
      (id) => id !== mergeTarget
    );
    setError(null);
    startTransition(async () => {
      const result = await mergeDevices(sourceIds, mergeTarget);
      if (result.error) {
        setError(result.error);
      } else {
        setDevices((prev) => prev.filter((d) => !sourceIds.includes(d.id)));
        setMergeMode(false);
        setMergeSelected(new Set());
        setMergeTarget(null);
      }
    });
  }

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

  const badge = (status: DeviceStatus) => (
    <span
      className={clsx(
        "inline-block rounded-full px-2 py-0.5 text-xs font-medium",
        STATUS_STYLES[status]
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );

  const renameForm = (
    <form onSubmit={handleRename} className="flex items-center gap-1">
      <input
        type="text"
        value={renameValue}
        onChange={(e) => setRenameValue(e.target.value)}
        autoFocus
        disabled={pending}
        className="w-40 rounded border border-border bg-code-bg px-2 py-0.5 text-sm text-label focus:border-border focus:outline-none"
      />
      <button
        type="submit"
        disabled={pending || !renameValue.trim()}
        className="text-xs text-label hover:underline disabled:opacity-50"
      >
        {pending ? "…" : "Save"}
      </button>
      <button
        type="button"
        onClick={() => setRenaming(null)}
        disabled={pending}
        className="text-xs text-muted hover:text-label"
      >
        Cancel
      </button>
    </form>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        {!mergeMode ? (
          <button
            type="button"
            onClick={() => {
              setMergeMode(true);
              setError(null);
            }}
            disabled={devices.length < 2 || pending}
            className="rounded-lg bg-overlay-hover px-3 py-1.5 text-xs font-medium text-label transition-colors hover:bg-overlay disabled:opacity-50"
          >
            Merge devices…
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleMerge}
              disabled={!mergeTarget || mergeSelected.size < 2 || pending}
              className="rounded-lg bg-overlay-hover px-3 py-1.5 text-xs font-medium text-label transition-colors hover:bg-overlay disabled:opacity-50"
            >
              {pending ? "Merging…" : "Merge selected"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMergeMode(false);
                setMergeSelected(new Set());
                setMergeTarget(null);
                setError(null);
              }}
              disabled={pending}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-label"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {mergeMode && (
        <p className="text-xs text-muted">
          Select 2+ devices, then pick one as the merge target. All data from
          the other devices will be moved to the target and the sources deleted.
        </p>
      )}

      {error && (
        <p className="rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      {devices.length === 0 ? (
        <p className="text-sm text-muted">No devices registered</p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted">
                  {mergeMode && <th className="w-8 pb-2 font-semibold" />}
                  <th className="pb-2 font-semibold">Label</th>
                  <th className="pb-2 font-semibold">Device ID</th>
                  {isManager && <th className="pb-2 font-semibold">Owner</th>}
                  <th className="pb-2 font-semibold">First seen</th>
                  <th className="pb-2 font-semibold">Last seen</th>
                  <th className="pb-2 font-semibold">Status</th>
                  {!mergeMode && (
                    <th className="pb-2 font-semibold text-right">Actions</th>
                  )}
                  {mergeMode && (
                    <th className="pb-2 font-semibold text-right">Target</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id} className="border-b border-border-dim">
                    {mergeMode && (
                      <td className="py-2">
                        <input
                          type="checkbox"
                          checked={mergeSelected.has(d.id)}
                          onChange={() => {
                            setMergeSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(d.id)) {
                                next.delete(d.id);
                                if (mergeTarget === d.id) setMergeTarget(null);
                              } else {
                                next.add(d.id);
                              }
                              return next;
                            });
                          }}
                          disabled={pending}
                          className="accent-label"
                        />
                      </td>
                    )}
                    <td className="py-2 text-label">
                      {renaming === d.id
                        ? renameForm
                        : deviceLabel(d.id, d.label)}
                    </td>
                    <td className="py-2">
                      <span
                        className="cursor-pointer font-mono text-xs text-muted transition-colors hover:text-label"
                        title={`Copy ${d.id}`}
                        onClick={() => navigator.clipboard.writeText(d.id)}
                      >
                        {d.id.length > 16 ? d.id.slice(0, 16) + "..." : d.id}
                      </span>
                    </td>
                    {isManager && (
                      <td className="py-2 text-label">{d.owner_name ?? "-"}</td>
                    )}
                    <td className="py-2 text-muted">{fmtDate(d.first_seen)}</td>
                    <td className="py-2 text-muted">{fmtDate(d.last_seen)}</td>
                    <td className="py-2">{badge(d.status)}</td>
                    {!mergeMode && (
                      <td className="py-2 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRenaming(d.id);
                              setRenameValue(d.label ?? "");
                              setError(null);
                            }}
                            disabled={pending}
                            className="text-xs text-muted transition-colors hover:text-label disabled:opacity-50"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleting(d.id);
                              setError(null);
                            }}
                            disabled={pending}
                            className="text-xs text-danger transition-colors hover:underline disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    )}
                    {mergeMode && (
                      <td className="py-2 text-right">
                        {mergeSelected.has(d.id) && (
                          <button
                            type="button"
                            onClick={() => setMergeTarget(d.id)}
                            disabled={pending}
                            className={clsx(
                              "rounded px-2 py-0.5 text-xs font-medium transition-colors",
                              mergeTarget === d.id
                                ? "bg-overlay-hover text-label"
                                : "text-muted hover:text-label"
                            )}
                          >
                            {mergeTarget === d.id ? "Target" : "Set as target"}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="divide-y divide-border-dim text-sm sm:hidden">
            {devices.map((d) => (
              <li key={d.id} className="space-y-2 py-3">
                <div className="flex items-center justify-between gap-2">
                  {mergeMode && (
                    <input
                      type="checkbox"
                      checked={mergeSelected.has(d.id)}
                      onChange={() => {
                        setMergeSelected((prev) => {
                          const next = new Set(prev);
                          if (next.has(d.id)) {
                            next.delete(d.id);
                            if (mergeTarget === d.id) setMergeTarget(null);
                          } else {
                            next.add(d.id);
                          }
                          return next;
                        });
                      }}
                      disabled={pending}
                      className="shrink-0 accent-label"
                    />
                  )}
                  <span className="truncate font-medium text-label">
                    {renaming === d.id
                      ? renameForm
                      : deviceLabel(d.id, d.label)}
                  </span>
                  {badge(d.status)}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted">
                  <span
                    className="cursor-pointer font-mono transition-colors hover:text-label"
                    title={`Copy ${d.id}`}
                    onClick={() => navigator.clipboard.writeText(d.id)}
                  >
                    {d.id.length > 16 ? d.id.slice(0, 16) + "..." : d.id}
                  </span>
                  {isManager && d.owner_name && (
                    <>
                      <span>·</span>
                      <span>{d.owner_name}</span>
                    </>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>
                    {fmtDate(d.first_seen)} — {fmtDate(d.last_seen)}
                  </span>
                  {!mergeMode && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRenaming(d.id);
                          setRenameValue(d.label ?? "");
                          setError(null);
                        }}
                        disabled={pending}
                        className="text-muted hover:text-label disabled:opacity-50"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleting(d.id);
                          setError(null);
                        }}
                        disabled={pending}
                        className="text-danger hover:underline disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                  {mergeMode && mergeSelected.has(d.id) && (
                    <button
                      type="button"
                      onClick={() => setMergeTarget(d.id)}
                      disabled={pending}
                      className={clsx(
                        "rounded px-2 py-0.5 text-xs font-medium",
                        mergeTarget === d.id
                          ? "bg-overlay-hover text-label"
                          : "text-muted hover:text-label"
                      )}
                    >
                      {mergeTarget === d.id ? "Target" : "Set as target"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* Delete confirmation modal */}
      {deleting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-backdrop p-4"
          onClick={() => !pending && setDeleting(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Delete device"
        >
          <div
            className="w-full max-w-md rounded-xl border border-border bg-background p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-heading">
              Delete device
            </h3>
            <p className="mt-2 text-sm text-label">
              This will permanently remove the device and all its synced data
              (rollups, sessions, and window summaries). This cannot be undone.
            </p>
            {error && (
              <p className="mt-3 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleting(null);
                  setError(null);
                }}
                disabled={pending}
                className="rounded-lg px-4 py-2 text-sm font-medium text-label hover:bg-overlay disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={pending}
                className="rounded-lg bg-danger-solid px-4 py-2 text-sm font-medium text-heading transition-colors hover:bg-danger-solid-hover disabled:opacity-50"
              >
                {pending ? "Deleting…" : "Delete device"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
