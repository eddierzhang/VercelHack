// Server-side calls to the agent, made as the signed-in visitor by forwarding their cookies.
import "server-only";

import { headers } from "next/headers";
import { Client } from "eve/client";

export async function eveClient(): Promise<Client> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const cookie = h.get("cookie");
  return new Client({
    // The agent is served beside the site, under /eve/v1. EVE_BASE_URL points at one started separately.
    baseUrl: process.env.EVE_BASE_URL ?? `${proto}://${host}`,
    headers: cookie ? { cookie } : {},
    redirect: "manual",
  });
}
