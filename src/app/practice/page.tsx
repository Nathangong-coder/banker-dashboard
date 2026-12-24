"use client";

import Link from "@/components/Link";
import { useState } from "react";
import { ArrowLeft, Check, ChevronRight, Eye, RotateCcw } from "lucide-react";
import { DECKS, type Card, type Deck } from "@/lib/prepDecks";
import { cn } from "@/lib/util";

/**
 * Interview practice (owner, 2026-12-24: one of the phone home's four tiles, "interview prep & other general prep"):
 * pick a deck, read the question, say your answer out loud, then "Show what to cover" to check yourself. "Again" puts
 * the card at the back, "Got it" moves on; the round ends when every card is a "Got it". The answers are outlines to
 * say in your own words, not scripts. ?deck=<id> opens one.
 */
export default function PracticePage() {
  const [id, setId] = useState(() => new URLSearchParams(window.location.search).get("deck") ?? "");
  const deck = DECKS.find((d) => d.id === id);
  const open = (next: string) => {
    setId(next);
    const q = new URLSearchParams(window.location.search);
    if (next) q.set("deck", next);
    else q.delete("deck");
    window.history.replaceState(null, "", window.location.pathname + (q.size ? `?${q}` : ""));
  };
  if (deck) return <Round key={deck.id} deck={deck} onBack={() => open("")} />;
  return (
    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <h1 className="text-[22px] leading-tight font-bold text-ink">Interview practice</h1>
      <p className="-mt-2 text-[14px] text-muted">Pick a deck. Answer each question out loud, then check what a strong answer covers.</p>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {DECKS.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => open(d.id)} className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-left active:bg-hover">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold text-ink">{d.title}</span>
                <span className="block text-[13px] text-muted">
                  {d.blurb} · {d.cards.length} cards
                </span>
              </span>
              <ChevronRight className="size-4 text-muted" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <Link href="/prep" className="flex min-h-12 items-center justify-between rounded-xl border border-line bg-panel px-4 text-[14px] font-medium text-ink active:bg-hover">
        Prep for a specific chat instead
        <ChevronRight className="size-4 text-muted" aria-hidden="true" />
      </Link>
    </div>
  );
}

function Round({ deck, onBack }: { deck: Deck; onBack: () => void }) {
  const [queue, setQueue] = useState<Card[]>(deck.cards);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const [again, setAgain] = useState(0);
  const card = queue[0];
  const total = deck.cards.length;
  const next = (ok: boolean) => {
    setShown(false);
    if (ok) setDone((n) => n + 1);
    else setAgain((n) => n + 1);
    setQueue((q) => (ok ? q.slice(1) : [...q.slice(1), q[0]]));
  };
  const btn = "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl text-[16px] font-semibold";
  return (
    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} aria-label="All decks" className="-ml-2 grid size-11 place-items-center text-muted">
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="text-[22px] leading-tight font-bold text-ink">{deck.title}</h1>
      </div>
      <div className="flex gap-1" role="img" aria-label={`${done} of ${total} done`}>
        {deck.cards.map((_, i) => (
          <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < done ? "bg-brass-strong" : "bg-track")} />
        ))}
      </div>
      {card ? (
        <>
          <button
            type="button"
            onClick={() => setShown(true)}
            aria-label={shown ? undefined : `${card.q} Show what to cover.`}
            className="flex min-h-[320px] flex-col gap-4 rounded-2xl border border-line bg-panel p-5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
          >
            <span className="text-[13px] font-semibold text-muted">
              Question {done + 1} of {total}
            </span>
            <span className="text-[24px] leading-snug font-bold text-ink">{card.q}</span>
            {shown ? (
              <span className="grid gap-1.5 border-t border-line pt-4">
                <span className="text-[13px] font-semibold text-brass-ink">What to cover</span>
                <span className="text-[17px] leading-relaxed text-ink-2">{card.a}</span>
              </span>
            ) : (
              <span className="mt-auto text-[14px] text-muted">Say your answer out loud, then check it.</span>
            )}
          </button>
          {shown ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => next(false)} className={cn(btn, "border border-line-2 bg-panel text-ink")}>
                <RotateCcw className="size-4" /> Again
              </button>
              <button type="button" onClick={() => next(true)} className={cn(btn, "bg-brass-strong text-white")}>
                <Check className="size-4" /> Got it
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setShown(true)} className={cn(btn, "bg-brass-strong text-white")}>
              <Eye className="size-4" /> Show what to cover
            </button>
          )}
        </>
      ) : (
        <div className="grid gap-3 py-6 text-center">
          <p className="text-[22px] font-bold text-ink">Round done</p>
          <p className="text-[15px] text-muted">{again ? `${total} cards, ${again} needed another go.` : `All ${total} on the first try.`}</p>
          <button
            type="button"
            onClick={() => {
              setQueue(deck.cards);
              setDone(0);
              setAgain(0);
            }}
            className={cn(btn, "bg-brass-strong text-white")}
          >
            <RotateCcw className="size-4" /> Go again
          </button>
          <button type="button" onClick={onBack} className={cn(btn, "border border-line-2 bg-panel text-ink")}>
            Another deck
          </button>
        </div>
      )}
    </div>
  );
}
