"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Clapperboard, Play } from "lucide-react";
import { cn } from "@/lib/util";
import { DEMOS, type DemoId } from "./demos";
import { embedUrl } from "./DemoVideo";
import { FullLoadLink } from "./StartLink";

/**
 * A product's demo video, or its placeholder (owner, 2026-11-30). The placeholder links into the live demo; on
 * localhost or with ?record=1 it also shows the shot list, as a reminder of what to record.
 */
export function DemoSlot({ id, className }: { id: DemoId; className?: string }) {
  const d = DEMOS[id];
  const v = embedUrl(d.url);
  const [showNotes, setShowNotes] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShowNotes(/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) || new URLSearchParams(window.location.search).has("record")), 0);
    return () => clearTimeout(t);
  }, []);
  if (v?.kind === "iframe")
    return (
      <div className={cn("aspect-video overflow-hidden rounded-2xl border border-line bg-subtle", className)}>
        <iframe src={v.src} title={d.title} className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" loading="lazy" />
      </div>
    );
  if (v?.kind === "video")
    return (
      <video src={v.src} controls preload="metadata" className={cn("aspect-video w-full rounded-2xl border border-line bg-subtle", className)}>
        <track kind="captions" />
      </video>
    );
  return (
    <div className={cn("relative flex aspect-video flex-col items-center justify-center overflow-hidden rounded-2xl bg-slab px-6 text-center text-white", className)}>
      <span className="grid size-14 place-items-center rounded-full bg-white/15 ring-1 ring-white/30">
        <Play className="ml-0.5 size-6 fill-white" />
      </span>
      <p className="mt-3 text-[16px] font-semibold">{d.title}</p>
      <p className="mt-1 text-[13px] text-white/70">Demo video coming soon · about {d.seconds >= 60 ? `${Math.round(d.seconds / 60)} min` : `${d.seconds} sec`}</p>
      <FullLoadLink href={d.demo} className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13.5px] font-medium text-ink hover:bg-white/90">
        Try it live instead <ArrowRight className="size-4" />
      </FullLoadLink>
      {showNotes && (
        <p className="absolute inset-x-3 bottom-3 flex items-start gap-1.5 rounded-lg bg-black/40 px-3 py-2 text-left text-[11.5px] text-white/90">
          <Clapperboard className="mt-0.5 size-3.5 shrink-0" />
          <span>
            <b>To record:</b> {d.record}
          </span>
        </p>
      )}
    </div>
  );
}
