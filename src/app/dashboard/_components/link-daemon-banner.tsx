"use client";

import {
  useState,
  useSyncExternalStore,
  useEffect,
  useRef,
  useCallback,
} from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import {
  Terminal,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  Loader2,
} from "lucide-react";

const INSTALL_DOCS_URL = "https://getbudi.dev/install";

type Platform = "macos" | "linux" | "windows" | "unknown";

const INSTALL_COMMANDS: Record<
  Platform,
  { label: string; command: string } | null
> = {
  macos: { label: "macOS", command: "brew install siropkin/budi/budi" },
  linux: {
    label: "Linux",
    command: "curl -fsSL https://getbudi.dev/install.sh | sh",
  },
  windows: {
    label: "Windows",
    command: 'powershell -c "irm https://getbudi.dev/install.ps1 | iex"',
  },
  unknown: null,
};

function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("mac")) return "macos";
  if (ua.includes("linux")) return "linux";
  if (ua.includes("win")) return "windows";
  return "unknown";
}

const subscribeNoop = () => () => {};
const getServerPlatform = (): Platform => "unknown";

function usePlatform(): Platform {
  return useSyncExternalStore(subscribeNoop, detectPlatform, getServerPlatform);
}

const PASSIVE_POLL_MS = 10_000;
const ACTIVE_POLL_MS = 5_000;
const ACTIVE_POLL_MAX_MS = 120_000;

export function LinkDaemonBanner({
  apiKey,
  workspaceName,
}: {
  apiKey: string;
  workspaceName?: string;
}) {
  const router = useRouter();
  const platform = usePlatform();
  const [copiedInstall, setCopiedInstall] = useState(false);
  const [copiedInit, setCopiedInit] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const activeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const initCommand = `budi cloud init --api-key ${apiKey} --force --yes`;
  const installInfo = INSTALL_COMMANDS[platform];

  // Passive background poll: auto-transition the moment a device registers.
  useEffect(() => {
    let cancelled = false;
    const id = setInterval(async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const res = await fetch("/api/freshness", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { deviceCount: number };
        if (data.deviceCount > 0 && !cancelled) {
          router.refresh();
        }
      } catch {
        // Network blip — try next tick.
      }
    }, PASSIVE_POLL_MS);

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [router]);

  // Clean up the active recheck timer on unmount.
  useEffect(() => {
    return () => {
      if (activeTimerRef.current) clearInterval(activeTimerRef.current);
    };
  }, []);

  function handleCopy(text: string, setter: (v: boolean) => void) {
    navigator.clipboard.writeText(text);
    setter(true);
    setTimeout(() => setter(false), 2000);
  }

  const recheck = useCallback(async () => {
    if (activeTimerRef.current) clearInterval(activeTimerRef.current);
    setChecking(true);
    setCheckFailed(false);

    async function poll(): Promise<boolean> {
      try {
        const res = await fetch("/api/freshness", { cache: "no-store" });
        if (!res.ok) return false;
        const data = (await res.json()) as { deviceCount: number };
        return data.deviceCount > 0;
      } catch {
        return false;
      }
    }

    if (await poll()) {
      setChecking(false);
      router.refresh();
      return;
    }

    const start = Date.now();
    activeTimerRef.current = setInterval(async () => {
      if (Date.now() - start > ACTIVE_POLL_MAX_MS) {
        if (activeTimerRef.current) clearInterval(activeTimerRef.current);
        activeTimerRef.current = null;
        setChecking(false);
        setCheckFailed(true);
        return;
      }
      if (await poll()) {
        if (activeTimerRef.current) clearInterval(activeTimerRef.current);
        activeTimerRef.current = null;
        setChecking(false);
        router.refresh();
      }
    }, ACTIVE_POLL_MS);
  }, [router]);

  return (
    <Card>
      <CardContent>
        <div className="mx-auto max-w-xl space-y-6 py-4">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-sky-500/10 text-sky-400">
              <Terminal className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-heading">
                {workspaceName
                  ? `Welcome to ${workspaceName}`
                  : "Get started with Budi Cloud"}
              </h2>
              <p className="mt-1 text-sm text-label">
                {workspaceName
                  ? "Install Budi locally to start contributing your AI coding spend to this workspace."
                  : "Install the budi daemon on your machine, then link this account to see your AI coding costs here."}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wide text-muted">
              Step 1 — Install budi
            </div>
            {installInfo ? (
              <>
                <div className="flex items-start gap-2">
                  <code className="block flex-1 rounded-lg bg-code-bg px-4 py-3 font-mono text-sm text-emerald-400">
                    {installInfo.command}
                  </code>
                  <button
                    onClick={() =>
                      handleCopy(installInfo.command, setCopiedInstall)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-overlay-hover px-3 py-2.5 text-sm font-medium text-label transition-colors hover:text-heading"
                  >
                    {copiedInstall ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copiedInstall ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="text-xs text-muted">
                  {installInfo.label} detected
                  {" · "}
                  <a
                    href={INSTALL_DOCS_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="underline decoration-dotted underline-offset-2 hover:text-label"
                  >
                    Other platforms
                  </a>
                </p>
              </>
            ) : (
              <div className="space-y-1.5">
                <p className="text-sm text-label">
                  Your platform wasn&apos;t auto-detected — pick a build from
                  the install page:
                </p>
                <a
                  href={INSTALL_DOCS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-overlay-hover px-4 py-2 text-sm font-medium text-heading transition-colors hover:text-label"
                >
                  View install instructions
                  <ExternalLink className="h-3.5 w-3.5 text-label" />
                </a>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wide text-muted">
              Step 2 — Link this account
            </div>
            <p className="text-sm text-label">
              Run this in your terminal after installing:
            </p>
            <div className="flex items-start gap-2">
              <code className="block flex-1 whitespace-pre-wrap rounded-lg bg-code-bg px-4 py-3 font-mono text-sm text-emerald-400">
                {initCommand}
              </code>
              <button
                onClick={() => handleCopy(initCommand, setCopiedInit)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-overlay-hover px-3 py-2.5 text-sm font-medium text-label transition-colors hover:text-heading"
              >
                {copiedInit ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedInit ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2 border-t border-border pt-5">
            <button
              onClick={recheck}
              disabled={checking}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500/10 px-4 py-2 text-sm font-medium text-sky-400 transition-colors hover:bg-sky-500/20 disabled:opacity-60"
            >
              {checking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Looking for your daemon…
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  I&apos;ve installed it — check now
                </>
              )}
            </button>
            {checkFailed && (
              <p className="text-xs text-amber-300">
                No daemon detected yet. Make sure you ran both commands above,
                then try again.
              </p>
            )}
            <p className="text-xs text-muted">
              <a
                href={INSTALL_DOCS_URL}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-dotted underline-offset-2 hover:text-label"
              >
                Docs
              </a>
              {" · "}
              <a
                href="https://github.com/siropkin/budi-cloud/issues"
                target="_blank"
                rel="noreferrer"
                className="underline decoration-dotted underline-offset-2 hover:text-label"
              >
                Troubleshooting
              </a>
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function FirstSyncInProgressBanner() {
  return (
    <Card>
      <CardContent>
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-sky-500/10 text-sky-400">
            <Terminal className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-semibold text-heading">
              Linked — waiting for your first sync
            </h2>
            <p className="mt-1 text-sm text-label">
              We&apos;ve heard from your local Budi daemon, but no usage data
              has been pushed yet. Use any AI coding tool for a few minutes and
              your stats will appear here automatically on the next sync.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
