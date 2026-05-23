import { Info } from "lucide-react";

export function MemberVisibilityNotice() {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-sky-500/20 bg-sky-500/5 px-4 py-3 text-sm text-label">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
      <p>
        You&rsquo;re viewing your own data only. The workspace manager sees full
        team data. Ask them to promote you to{" "}
        <span className="font-medium text-heading">manager</span> to see
        workspace-wide rollups.
      </p>
    </div>
  );
}
