import { signOut } from "@/app/actions/auth";
import { LogOut } from "lucide-react";

export function UserMenu({
  displayName,
  email,
}: {
  displayName: string | null;
  email: string | null;
}) {
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="hidden text-right sm:block">
        <p className="text-sm font-medium text-label">
          {displayName || "User"}
        </p>
        {email && <p className="hidden text-xs text-muted md:block">{email}</p>}
      </div>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded-lg p-2 text-label transition-colors hover:bg-overlay hover:text-heading"
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
