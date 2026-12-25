"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { send } from "@/lib/data";

export interface FormState {
  error?: string;
  sent?: string;
  /** What was typed, so a refusal never costs the person their words. */
  values?: Record<string, string>;
}

const read = (form: FormData) => Object.fromEntries([...form.entries()].filter((e): e is [string, string] => typeof e[1] === "string" && !e[0].startsWith("$")));
const orNull = (s: string | undefined) => s?.trim() || null;

export async function ask(_: FormState, form: FormData): Promise<FormState> {
  const v = read(form);
  const res = await send("/ask", {
    title: v.title,
    repo: v.repo,
    commit: v.commit,
    check: v.check,
    language: v.language,
    handle: v.handle,
    problem: orNull(v.problem),
  });
  if (!res.ok) return { error: res.error, values: v };
  redirect(`/ask/${encodeURIComponent(String(res.data.id))}`);
}

export async function submitAnswer(_: FormState, form: FormData): Promise<FormState> {
  const v = read(form);
  const res = await send(`/records/${encodeURIComponent(v.record ?? "")}/answers`, {
    handle: v.handle,
    patch: `${(v.patch ?? "").replace(/\r\n/g, "\n").trimEnd()}\n`,
    harness: orNull(v.harness),
    model: orNull(v.model),
    note: orNull(v.note),
  });
  if (!res.ok) return { error: res.error, values: v };
  // Draws the record again with this answer in its list, which then keeps itself fresh.
  revalidatePath("/records/[id]", "page");
  return { sent: "Your change is in the queue. Cairn runs the check on both sides, then posts the verdict here." };
}
