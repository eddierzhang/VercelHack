"use server";

import { revalidatePath } from "next/cache";
import { resetMemory } from "@/lib/store";

/** Starting from the landing page starts clean: earlier runs' saved state is archived first, then cleared. */
export async function startFresh(): Promise<{ archived: number }> {
  let archived = 0;
  try {
    archived = (await resetMemory()).archived;
  } catch (error) {
    console.error("startFresh: reset failed", error); // the visitor still gets in; old state just stays
  }
  revalidatePath("/", "layout");
  return { archived };
}
