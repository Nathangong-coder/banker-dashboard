"use client";

import { create } from "zustand";
import { Pencil } from "lucide-react";
import { useStore } from "@/lib/store";
import { ContactModal } from "./ContactModal";

/**
 * Edit anyone from anywhere (owner, 2026-12-01: "hard for me to edit a contact, I want it editable in a lot of
 * places"): `openContactEditor(id)` opens the full editor (ContactModal), mounted once in Shell, so any list that
 * shows a person can offer an Edit pencil next to the name without its own modal state.
 */
const useEditor = create<{ id: string | null }>(() => ({ id: null }));

export const openContactEditor = (id: string) => useEditor.setState({ id });

export function ContactEditorHost() {
  const id = useEditor((s) => s.id);
  const contact = useStore((s) => (id ? s.contacts.find((c) => c.id === id) : undefined));
  return <ContactModal contact={contact ?? null} onClose={() => useEditor.setState({ id: null })} />;
}

/** A small pencil that opens the editor. Safe inside links and clickable rows (it doesn't follow or bubble). */
export function EditContactButton({ id, name, className = "" }: { id: string; name?: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openContactEditor(id);
      }}
      title={name ? `Edit ${name}` : "Edit"}
      aria-label={name ? `Edit ${name}` : "Edit contact"}
      className={`inline-grid size-6 shrink-0 place-items-center rounded text-muted hover:bg-hover hover:text-brass-ink focus-visible:outline-2 focus-visible:outline-brass-strong ${className}`}
    >
      <Pencil className="size-3.5" />
    </button>
  );
}
