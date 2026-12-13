"use client";

import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { Button, Modal, toast } from "./ui";
import { replaceTasteFirm, useTaste } from "@/lib/tasteActions";
import { TASTE_MAX } from "@/lib/taste";

/** Starring an 11th bank: "Your top 10 is full: replace which?" (mounted once in Shell; lib/tasteActions.ts asks). */
export function TasteFullHost() {
  const [want, setWant] = useState<{ key: string; name: string } | null>(null);
  const taste = useTaste();
  useEffect(() => {
    const on = (e: Event) => setWant((e as CustomEvent<{ key: string; name: string }>).detail);
    window.addEventListener("taste-full", on);
    return () => window.removeEventListener("taste-full", on);
  }, []);
  return (
    <Modal open={!!want} onClose={() => setWant(null)} title={`Your top ${TASTE_MAX} is full`}>
      {want && (
        <div className="space-y-3 text-[13px]">
          <p className="text-ink-2">Replace which bank with {want.name}? It takes that bank&apos;s place in your order.</p>
          <ol className="divide-y divide-line rounded-lg border border-line">
            {(taste?.firms ?? []).map((f, i) => (
              <li key={f.key} className="flex items-center gap-2 px-3 py-1.5">
                <span className="num w-5 text-right text-[12px] text-muted">{i + 1}</span>
                <Star className="size-3.5 fill-current text-amber" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-ink">{f.name}</span>
                <Button
                  size="sm"
                  onClick={() => {
                    replaceTasteFirm(f.key, want);
                    toast.ok(`${want.name} replaced ${f.name} in your top ${TASTE_MAX}.`);
                    setWant(null);
                  }}
                >
                  Replace
                </Button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Modal>
  );
}
