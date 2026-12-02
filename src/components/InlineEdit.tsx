"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, Pencil, X } from "lucide-react";

/**
 * Click-to-edit for one value on a record page (docs/DESIGN.md D-1 "inline edit: pencil"; owner, 2026-12-01: "I want
 * it editable… especially when I actually open individual contacts"). Shows the value with a pencil; clicking either
 * opens the input in place. Enter or leaving the field saves, Esc cancels. Long text saves on leaving or Ctrl+Enter.
 */
type Kind = "text" | "email" | "url" | "tel" | "date" | "number" | "textarea" | "select";

export function InlineEdit({
  label,
  value,
  display,
  onSave,
  kind = "text",
  options,
  suggestions,
  placeholder,
}: {
  label: string;
  /** The raw value the input starts with. */
  value: string;
  /** What to show when not editing (defaults to the value, or "—"). */
  display?: ReactNode;
  onSave: (v: string) => void;
  kind?: Kind;
  options?: { value: string; label: string }[];
  /** Typeahead suggestions (a datalist): pick one or type your own. */
  suggestions?: string[];
  placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement & HTMLSelectElement>(null);
  const listId = useId();
  const cancelled = useRef(false);

  useEffect(() => {
    if (!editing) return;
    ref.current?.focus();
    if (kind !== "select" && kind !== "date") ref.current?.select?.();
  }, [editing, kind]);

  const open = () => {
    cancelled.current = false;
    setDraft(value);
    setEditing(true);
  };
  const commit = (v = draft) => {
    setEditing(false);
    // Once per opening: a select saves on change, then its blur would save again.
    if (cancelled.current) return;
    cancelled.current = true;
    if (v.trim() !== value.trim()) onSave(v);
  };
  const cancel = () => {
    cancelled.current = true;
    setEditing(false);
  };

  if (!editing)
    return (
      <span className="group/ie inline-flex max-w-full items-start gap-1">
        {/* The value itself is clickable for the mouse; keyboard and screen readers get one "Edit <label>" button (the pencil). */}
        <span role="presentation" onClick={open} title={`Click to edit ${label.toLowerCase()}`} className="min-w-0 cursor-text rounded-sm text-left break-words hover:bg-hover">
          {display ?? (value ? value : <span className="text-muted">—</span>)}
        </span>
        <button
          type="button"
          onClick={open}
          aria-label={`Edit ${label}`}
          title={`Edit ${label}`}
          className="grid size-5 shrink-0 place-items-center rounded text-muted opacity-60 group-hover/ie:opacity-100 hover:bg-hover hover:text-brass-ink focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-brass-strong"
        >
          <Pencil className="size-3" />
        </button>
      </span>
    );

  const common = {
    "aria-label": label,
    className: "w-full min-w-0 rounded border border-line-2 bg-panel px-2 py-1 text-[13px] text-ink focus:outline-2 focus:outline-brass-strong",
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      } else if (e.key === "Enter" && (kind !== "textarea" || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        commit();
      }
    },
    onBlur: () => commit(),
  };

  return (
    <span className="flex w-full max-w-[420px] items-start gap-1">
      {kind === "textarea" ? (
        <textarea ref={ref} rows={4} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} {...common} />
      ) : kind === "select" ? (
        <select
          ref={ref}
          value={draft}
          {...common}
          onChange={(e) => {
            setDraft(e.target.value);
            commit(e.target.value);
          }}
        >
          {options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <>
          <input ref={ref} type={kind} value={draft} min={kind === "number" ? 0 : undefined} list={suggestions ? listId : undefined} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} {...common} />
          {suggestions && (
            <datalist id={listId}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          )}
        </>
      )}
      {/* onMouseDown so the click lands before the input's blur. */}
      <button
        type="button"
        aria-label={`Save ${label}`}
        title="Save (Enter)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => commit()}
        className="grid size-7 shrink-0 place-items-center rounded text-brass-ink hover:bg-hover"
      >
        <Check className="size-3.5" />
      </button>
      <button type="button" aria-label="Cancel" title="Cancel (Esc)" onMouseDown={(e) => e.preventDefault()} onClick={cancel} className="grid size-7 shrink-0 place-items-center rounded text-muted hover:bg-hover">
        <X className="size-3.5" />
      </button>
    </span>
  );
}
