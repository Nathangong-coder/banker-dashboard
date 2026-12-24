"use client";

import { useState } from "react";
import { Puzzle, X } from "lucide-react";
import { useExtension } from "@/lib/applyBridge";
import { SITE } from "@/lib/site";
import { Button } from "./ui";

/** a > b for "1.22.0"-style versions. */
export function versionNewer(a: string, b: string) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

/** The extension in this browser is older than the one this dashboard was built with (its newer switches don't reach us). */
export function useExtensionOutdated() {
  const v = useExtension((s) => s.version);
  // A copy from the Chrome Web Store updates itself once Google has approved the new version: nothing to press.
  const fromStore = useExtension((s) => s.build === "store");
  return !!v && !fromStore && versionNewer(SITE.extension.version, v) ? v : null;
}

/**
 * Every page (owner, 2026-11-30: "the extension is still not working… I had the Gmail box checked"): the Coverage tab
 * was talking to extension 1.20.0 while the folder held 1.22.0. An unpacked extension keeps running the copy Chrome
 * loaded until you press its reload button, and 1.20.0 never told the dashboard Gmail scheduling was on. Only the
 * Applications page used to say so; now any page does, and says exactly what to press.
 */
export function ExtensionUpdateBar() {
  const stale = useExtension((s) => s.stale);
  const old = useExtensionOutdated();
  const key = `coverage:ext-bar:${old ?? ""}`;
  const [hidden, setHidden] = useState(() => {
    try {
      return !!old && sessionStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  if (!stale && (!old || hidden)) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 border-b border-amber/40 bg-amber-soft px-4 py-1.5 text-[12.5px] text-ink">
      <Puzzle className="size-3.5 shrink-0 text-amber" />
      {stale ? (
        <>
          The Coverage extension was reloaded after this tab opened, so this tab can&apos;t reach it.
          <Button size="sm" variant="primary" onClick={() => window.location.reload()}>
            Reload this tab
          </Button>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1">
            Chrome is still running Coverage extension v{old}; this dashboard needs v{SITE.extension.version} (Gmail scheduling, LinkedIn people search). Open{" "}
            <b className="font-medium">chrome://extensions</b>, press the reload arrow on Coverage (or update it from the Chrome Web Store), then reload this tab.
          </span>
          <Button size="sm" onClick={() => window.location.reload()}>
            Reload this tab
          </Button>
          <button
            type="button"
            aria-label="Hide until next time"
            onClick={() => {
              setHidden(true);
              try {
                sessionStorage.setItem(key, "1");
              } catch {}
            }}
            className="grid size-6 place-items-center rounded text-muted hover:bg-hover hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        </>
      )}
    </div>
  );
}
