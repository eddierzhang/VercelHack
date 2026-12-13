// Folds the agent's event stream into what the Run screen shows. The timeline is a pure
// view of this state; nothing here talks to the network.

export type RunEvent = { type: string; data?: Record<string, any>; meta?: { at?: string } };

export const STEP_KEYS = ["snapshot", "decide", "chains", "brief", "approval"] as const;
export type StepKey = (typeof STEP_KEYS)[number];
export type StepStatus = "waiting" | "running" | "done" | "failed" | "needs-approval";

export type Step = {
  status: StepStatus;
  startedAt: number | null;
  endedAt: number | null;
  input: unknown;
  output: unknown;
  /** The raw error, for the expand control. */
  error: string | null;
};

export type CompetitorRow = { id: string; name: string; status: "running" | "done" | "failed"; detail: string | null };

export type Approval = {
  interactionId: string;
  prompt: string;
  options: { id: string; label: string }[];
  status: "open" | "approved" | "discarded" | "withdrawn";
  /** Where the answer came from, once there is one. */
  answeredFrom: "here" | "the Board" | null;
};

export type RunState = {
  steps: Record<StepKey, Step>;
  competitors: CompetitorRow[];
  approval: Approval | null;
  /** A plain-words reason the run stopped early, when it did. */
  error: string | null;
  runId: string | null;
  sample: boolean;
  kept: { id: string; competitor: string; change: string }[];
  dismissed: { competitor: string; page: string; reason: string }[];
  notChecked: { competitor: string; page: string; error: string }[];
  results: { id: string; chain: string; runway: string }[];
  baselineRunway: number | null;
  /** The draft brief as the agent built it (validated by the screen that renders it). */
  brief: unknown;
  published: { url: string | null; stored: boolean } | null;
  /** The agent's closing message for the run. */
  reply: string | null;
  started: boolean;
  finished: boolean;
  noChanges: boolean;
};

const TOOL_STEP: Record<string, StepKey> = {
  snapshot_competitors: "snapshot",
  run_chains: "chains",
  build_brief: "brief",
  publish_brief: "approval",
};

const emptyStep = (): Step => ({ status: "waiting", startedAt: null, endedAt: null, input: null, output: null, error: null });

export function initialRunState(): RunState {
  return {
    steps: { snapshot: emptyStep(), decide: emptyStep(), chains: emptyStep(), brief: emptyStep(), approval: emptyStep() },
    competitors: [],
    approval: null,
    error: null,
    runId: null,
    sample: false,
    kept: [],
    dismissed: [],
    notChecked: [],
    results: [],
    baselineRunway: null,
    brief: null,
    published: null,
    reply: null,
    started: false,
    finished: false,
    noChanges: false,
  };
}

const time = (event: RunEvent) => {
  const at = event.meta?.at ? Date.parse(event.meta.at) : NaN;
  return Number.isNaN(at) ? null : at;
};

const errorText = (error: unknown): string => {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
  return error === undefined || error === null ? "The step did not finish." : JSON.stringify(error);
};

export function reduceRun(events: readonly RunEvent[]): RunState {
  let state = initialRunState();
  const calls = new Map<string, StepKey>();
  const deliveries = new Map<string, string>(); // deliveryId → channel it arrived on
  const responses = new Map<string, string>(); // responseId → deliveryId
  let publishCall: string | null = null;

  const patch = (key: StepKey, change: Partial<Step>) => {
    state = { ...state, steps: { ...state.steps, [key]: { ...state.steps[key], ...change } } };
  };

  for (const event of events) {
    const data = event.data ?? {};
    const at = time(event);
    switch (event.type) {
      case "delivery.admitted":
        if (typeof data.deliveryId === "string") deliveries.set(data.deliveryId, String(data.source?.channel ?? ""));
        break;

      case "turn.started":
        // A turn after a finished run is a follow-up question or a new run; keep the run's state until a new one starts.
        state = { ...state, started: true };
        break;

      case "call.requested": {
        const key = TOOL_STEP[data.capability?.name];
        if (!key) break;
        if (key === "snapshot") {
          // A fresh run in the same session ("Run again") starts the timeline over.
          state = { ...initialRunState(), started: true, sample: data.input?.demo === true };
          calls.clear();
        }
        calls.set(data.callId, key);
        patch(key, { status: "running", startedAt: at, input: data.input ?? null, endedAt: null, error: null });
        if (key === "chains") {
          if (state.steps.decide.status !== "done") patch("decide", { status: "done", endedAt: at });
          const signals = (data.input?.signals ?? []) as RunState["kept"];
          state = {
            ...state,
            kept: signals.map((s) => ({ id: s.id, competitor: s.competitor, change: s.change })),
            dismissed: (data.input?.dismissed ?? []) as RunState["dismissed"],
            noChanges: signals.length === 0,
          };
        }
        if (key === "approval") publishCall = data.callId;
        break;
      }

      case "call.settled": {
        const key = calls.get(data.callId);
        if (!key) break;
        if (data.outcome === "completed") {
          patch(key, { status: "done", endedAt: at, output: data.output ?? null });
          if (key === "snapshot") {
            patch("decide", { status: "running", startedAt: at });
            state = {
              ...state,
              runId: data.output?.runId ?? state.runId,
              notChecked: (data.output?.notChecked ?? []) as RunState["notChecked"],
            };
          }
          if (key === "chains") {
            state = {
              ...state,
              results: (data.output?.results ?? []) as RunState["results"],
              baselineRunway: typeof data.output?.baselineRunway === "number" ? data.output.baselineRunway : null,
            };
          }
        } else if (key === "approval" && state.approval?.status === "discarded") {
          // Declined by a person: the step is finished, not broken.
          patch(key, { status: "done", endedAt: at });
        } else {
          patch(key, { status: "failed", endedAt: at, error: errorText(data.error ?? data.output) });
        }
        break;
      }

      case "data.emitted": {
        const value = data.value ?? {};
        if (data.kind === "competitor") {
          const row: CompetitorRow = { id: value.id, name: value.name, status: value.status, detail: value.detail ?? null };
          const others = state.competitors.filter((c) => c.id !== row.id);
          const index = state.competitors.findIndex((c) => c.id === row.id);
          state = { ...state, competitors: index < 0 ? [...others, row] : state.competitors.map((c) => (c.id === row.id ? row : c)) };
        } else if (data.kind === "brief-draft") {
          state = { ...state, brief: value, runId: value?.meta?.runId ?? state.runId };
        } else if (data.kind === "brief-published") {
          state = { ...state, published: { url: value.url ?? null, stored: value.stored === true } };
        }
        break;
      }

      case "interaction.opened": {
        if (data.request?.kind !== "approval" || (publishCall && data.subject?.callId && data.subject.callId !== publishCall)) break;
        state = {
          ...state,
          approval: {
            interactionId: data.interactionId,
            prompt: String(data.request.prompt ?? ""),
            options: (data.request.options ?? []).map((o: { id: string; label: string }) => ({ id: o.id, label: o.label })),
            status: "open",
            answeredFrom: null,
          },
        };
        patch("approval", { status: "needs-approval" });
        break;
      }

      case "response.submitted":
        if (typeof data.responseId === "string") responses.set(data.responseId, String(data.deliveryId ?? ""));
        break;

      case "interaction.settled": {
        if (!state.approval || data.interactionId !== state.approval.interactionId) break;
        const channel = deliveries.get(responses.get(data.cause?.responseId ?? "") ?? "") ?? "";
        const status = data.outcome === "accepted" ? "approved" : data.outcome === "declined" ? "discarded" : "withdrawn";
        state = {
          ...state,
          approval: { ...state.approval, status, answeredFrom: status === "withdrawn" ? null : channel.includes("board") ? "the Board" : "here" },
        };
        patch("approval", { status: status === "approved" ? "running" : status === "discarded" ? "done" : "failed", endedAt: status === "approved" ? null : at });
        if (status === "withdrawn") patch("approval", { error: "The approval request was withdrawn before anyone answered." });
        break;
      }

      case "content.completed":
        if (data.kind === "text" && data.phase === "reply" && state.started && !state.finished) state = { ...state, reply: String(data.value ?? "") };
        break;

      case "turn.settled": {
        if (state.finished) break; // a later follow-up turn does not change the run's outcome
        if (state.steps.snapshot.status === "waiting") break; // a turn that never started a run
        state = { ...state, finished: true };
        if (state.steps.decide.status === "running") patch("decide", { status: "done", endedAt: at });
        if (data.outcome !== "completed") {
          const stopped = data.outcome === "cancelled" ? "The run was stopped before it finished." : "The run stopped before it finished.";
          state = { ...state, error: stopped };
          for (const key of STEP_KEYS) {
            if (state.steps[key].status === "running" || state.steps[key].status === "needs-approval") {
              patch(key, { status: "failed", endedAt: at, error: state.steps[key].error ?? stopped });
            }
          }
        }
        break;
      }
    }
  }

  const failed = STEP_KEYS.find((key) => state.steps[key].status === "failed");
  if (failed && !state.error) state = { ...state, error: `The “${STEP_WORDS[failed]}” step did not finish.` };
  return state;
}

export const STEP_WORDS: Record<StepKey, string> = {
  snapshot: "Checking your competitors' pages",
  decide: "Deciding which changes matter",
  chains: "Working out the effect on your runway",
  brief: "Writing your brief",
  approval: "Waiting for your approval",
};

/** Is the run still going, or waiting on a person? */
export function isActive(state: RunState): boolean {
  return state.started && !state.finished;
}
