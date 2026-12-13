// Who may see company data and run the agent: anyone holding the shared passcode.
import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GATE_COOKIE, gateToken } from "@engine/gate";

export const gateConfigured = () => Boolean(process.env.RADAR_PASSCODE);

/** On a developer's machine with no passcode set, the gate is open. Anywhere else it fails closed. */
export const openForLocalDev = () => !gateConfigured() && process.env.NODE_ENV !== "production" && !process.env.VERCEL;

export async function isSignedIn(): Promise<boolean> {
  if (openForLocalDev()) return true;
  if (!gateConfigured()) return false;
  return (await cookies()).get(GATE_COOKIE)?.value === gateToken(process.env.RADAR_PASSCODE!);
}

export async function requireUser(): Promise<void> {
  if (!(await isSignedIn())) redirect("/sign-in");
}
