"use server";

import { cookies } from "next/headers";
import { baselineOf } from "@engine/engine";
import { requireUser } from "@/lib/auth";
import { parseCompany } from "@/lib/company-input";
import { PROFILE_COOKIE } from "@/lib/profile";

/** After a rejected save, `typed` carries what was entered back to the form so nothing has to be retyped. */
export type CompanyState = { error?: string; typed?: Record<string, string>; saved?: { name: string; runway: number } } | null;

export async function saveCompany(_: CompanyState, formData: FormData): Promise<CompanyState> {
  await requireUser();
  const result = parseCompany((name) => String(formData.get(name) ?? ""));
  if (!result.ok) {
    const typed = Object.fromEntries([...formData.entries()].filter(([key, value]) => !key.startsWith("$") && typeof value === "string")) as Record<string, string>;
    return { error: result.error, typed };
  }
  (await cookies()).set(PROFILE_COOKIE, JSON.stringify(result.profile), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return { saved: { name: result.profile.name, runway: baselineOf(result.profile).runway } };
}

export async function resetCompany(): Promise<void> {
  await requireUser();
  (await cookies()).delete(PROFILE_COOKIE);
}
