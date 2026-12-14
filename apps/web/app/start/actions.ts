"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { parseCompany } from "@/lib/company-input";
import { PROFILE_COOKIE } from "@/lib/profile";
import { newRunHref } from "@/lib/start-run";

export type StartState = { error: string; typed: Record<string, string> } | null;

/** Saves the visitor's business details, then starts a first run on real competitors chosen from them. */
export async function beginDemo(_: StartState, formData: FormData): Promise<StartState> {
  const typed = Object.fromEntries([...formData.entries()].filter(([key, value]) => !key.startsWith("$") && typeof value === "string")) as Record<string, string>;
  const fail = (error: string): StartState => ({ error, typed });
  const description = String(formData.get("description") ?? "").trim();
  if (description.length < 10) return fail("Describe what your business does in a sentence or two.");
  const result = parseCompany((name) => String(formData.get(name) ?? ""));
  if (!result.ok) return fail(result.error);
  (await cookies()).set(PROFILE_COOKIE, JSON.stringify(result.profile), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect(newRunHref("first"));
}
