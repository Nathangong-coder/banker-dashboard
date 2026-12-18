"use client";

import { useEffect, useState } from "react";
import { Megaphone, X } from "lucide-react";
import Link from "@/components/Link";

/**
 * The admins' message to everyone (owner, 2026-12-17; /admin → Message to everyone, /api/announcement): one bar under
 * the header, read once per page load, hidden after you close it (per message, this browser).
 */
const SEEN = "coverage:announcement-closed";

export function AnnouncementBar() {
  const [a, setA] = useState<{ id: string; text: string; link: string | null } | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/announcement", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { announcement: { id: string; text: string; link: string | null } | null } | null) => {
        if (live && j?.announcement && localStorage.getItem(SEEN) !== j.announcement.id) setA(j.announcement);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!a) return null;
  return (
    <div role="status" className="flex items-center gap-2 border-b border-line bg-blue-soft px-3 py-1.5 text-[13px] text-ink">
      <Megaphone className="size-4 shrink-0 text-blue" aria-hidden />
      <span className="min-w-0 flex-1">
        {a.text}
        {a.link && (
          <>
            {" "}
            {a.link.startsWith("/") ? (
              <Link href={a.link} className="font-semibold text-brass-ink underline">
                Open
              </Link>
            ) : (
              <a href={a.link} target="_blank" rel="noreferrer" className="font-semibold text-brass-ink underline">
                Open
              </a>
            )}
          </>
        )}
      </span>
      <button
        type="button"
        aria-label="Close this message"
        onClick={() => (localStorage.setItem(SEEN, a.id), setA(null))}
        className="grid size-7 place-items-center rounded hover:bg-hover"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
