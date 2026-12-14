// Whose numbers the site shows: the ones typed into "Your numbers" in this browser, or the
// sample company's until then. They are kept in a cookie, so they belong to one browser.
import "server-only";

import { cookies } from "next/headers";
import { baselineOf } from "@engine/engine";
import { profileSchema, type Profile } from "@engine/schemas";
import { baseline as sampleBaseline, profile as sampleProfile } from "./workspace";

export const PROFILE_COOKIE = "radar-profile";

export async function currentProfile(): Promise<{ profile: Profile; baseline: ReturnType<typeof baselineOf>; custom: boolean }> {
  const raw = (await cookies()).get(PROFILE_COOKIE)?.value;
  if (raw) {
    try {
      const profile = profileSchema.parse(JSON.parse(raw));
      return { profile, baseline: baselineOf(profile), custom: true };
    } catch {
      // An unreadable cookie falls back to the sample company rather than breaking every page.
    }
  }
  return { profile: sampleProfile, baseline: sampleBaseline, custom: false };
}
