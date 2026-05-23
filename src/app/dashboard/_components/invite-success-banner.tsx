"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { CheckCircle2, X } from "lucide-react";

export function InviteSuccessBanner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const joined = searchParams.get("joined");
  const role = searchParams.get("role");
  const inviter = searchParams.get("inviter");

  const dismiss = useCallback(() => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("joined");
    next.delete("role");
    next.delete("inviter");
    const qs = next.toString();
    router.replace(`/dashboard${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [router, searchParams]);

  if (!joined) return null;

  return (
    <div className="flex items-start gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm text-label">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
      <p className="flex-1">
        You&rsquo;ve joined{" "}
        <span className="font-medium text-heading">{joined}</span>
        {role && (
          <>
            {" "}
            as a <span className="font-medium text-heading">{role}</span>
          </>
        )}
        .
        {inviter && (
          <>
            {" "}
            Invited by{" "}
            <span className="font-medium text-heading">{inviter}</span>.
          </>
        )}
      </p>
      <button
        onClick={dismiss}
        className="shrink-0 text-muted transition-colors hover:text-label"
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
