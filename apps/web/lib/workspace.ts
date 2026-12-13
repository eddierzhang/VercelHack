// The three files that define what is watched and on what assumptions. They live with the
// agent and are read-only here: changes go through a pull request. (Competitors a scan adds
// on its own are kept in storage instead; see loadAddedCompetitors in store.ts.)
import chainsJson from "../../../agent/sandbox/workspace/chains.json";
import competitorsJson from "../../../agent/sandbox/workspace/competitors.json";
import profileJson from "../../../agent/sandbox/workspace/profile.json";
import { baselineOf } from "@engine/engine";
import { chainsFileSchema, competitorsFileSchema, profileSchema } from "@engine/schemas";

export const profile = profileSchema.parse(profileJson);
export const chains = chainsFileSchema.parse(chainsJson).chains;
export const competitors = competitorsFileSchema.parse(competitorsJson).competitors;
export const baseline = baselineOf(profile);

type AutoAdd = { enabled: boolean; maxPerScan: number; maxTotal: number; keywords: string[]; blocked: string[] };
/** The rules for competitors a scan may add on its own. */
export const autoAdd: AutoAdd = {
  enabled: false,
  maxPerScan: 0,
  maxTotal: 0,
  keywords: [],
  blocked: [],
  ...(competitorsJson as { autoAdd?: Partial<AutoAdd> }).autoAdd,
};
