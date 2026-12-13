// The shared-passcode gate. The site sets a cookie once the passcode is entered; the site and
// the agent both check it. The cookie holds a keyed hash, never the passcode itself.
import { createHmac, timingSafeEqual } from "node:crypto";

export const GATE_COOKIE = "radar_pass";

export function gateToken(passcode: string): string {
  return createHmac("sha256", passcode).update("runway-radar-gate-v1").digest("hex");
}

/** True when the Cookie header carries the token for this passcode. */
export function cookieHasToken(cookieHeader: string | null | undefined, passcode: string | undefined): boolean {
  if (!passcode || !cookieHeader) return false;
  const expected = Buffer.from(gateToken(passcode));
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== GATE_COOKIE) continue;
    const given = Buffer.from(rest.join("="));
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  return false;
}
