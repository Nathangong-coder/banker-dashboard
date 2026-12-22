import { z } from "zod";

/**
 * A career board the server may list (lib/server/boards.ts). Only these systems' own hosts are ever fetched, never an
 * address someone typed (SSRF guard), so the shapes are strict. Shared by Find jobs and opening alerts.
 */
export const BoardZ = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("workday"), host: z.string().regex(/^[a-z0-9-]{1,63}\.wd\d{1,3}\.(myworkdayjobs|myworkdaysite)\.com$/), tenant: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/), site: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/), company: z.string().max(120).optional() }),
  z.object({ kind: z.literal("greenhouse"), board: z.string().regex(/^[a-z0-9_-]{1,80}$/), company: z.string().max(120).optional() }),
  z.object({ kind: z.literal("lever"), board: z.string().regex(/^[a-z0-9_-]{1,80}$/), company: z.string().max(120).optional() }),
]);
