"use client";

import { useEffect, useState, useTransition } from "react";
import { startCustomRun, type CustomRunInput } from "@/app/actions";

type Row = { name: string; pricingUrl: string; changelogUrl: string };
type Saved = {
  url: string;
  name: string;
  mrr: string;
  netBurn: string;
  cash: string;
  growth: string;
  churn: string;
  margin: string;
  price: string;
  competitors: Row[];
};

const KEY = "runway-radar-startup-form";
const EMPTY_ROW: Row = { name: "", pricingUrl: "", changelogUrl: "" };
const EMPTY: Saved = {
  url: "",
  name: "",
  mrr: "",
  netBurn: "",
  cash: "",
  growth: "",
  churn: "",
  margin: "",
  price: "",
  competitors: [{ ...EMPTY_ROW }],
};

/** "50k", "2.5M", "$120,000" → a number. Empty → undefined. */
function amount(text: string): number | undefined {
  const t = text.trim().replace(/[$,\s]/g, "").toLowerCase();
  if (!t) return undefined;
  const m = t.match(/^(-?\d+(?:\.\d+)?)([km]?)$/);
  if (!m) return Number.NaN;
  return Number(m[1]) * (m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : 1);
}
/** "8" or "8%" → 0.08. Empty → undefined. */
function rate(text: string): number | undefined {
  const t = text.trim().replace("%", "");
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n / 100 : Number.NaN;
}

/** Your startup's link and numbers, plus the competitors you name, for a one-off run. */
export function StartupForm() {
  const [form, setForm] = useState<Saved>(EMPTY);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setForm({ ...EMPTY, ...(JSON.parse(saved) as Saved) });
    } catch {
      // Unreadable storage: start from an empty form.
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(form));
    } catch {
      // Storage blocked: the form still works, it just won't be remembered.
    }
  }, [form]);

  const set = (key: keyof Saved) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });
  const setRow = (i: number, key: keyof Row) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, competitors: form.competitors.map((r, j) => (j === i ? { ...r, [key]: e.target.value } : r)) });

  function submit() {
    setProblem("");
    const numbers = {
      mrr: amount(form.mrr),
      netBurn: amount(form.netBurn),
      cash: amount(form.cash),
      monthlyGrowth: rate(form.growth),
      monthlyChurn: rate(form.churn),
      grossMargin: rate(form.margin),
      pricePerSeat: amount(form.price),
    };
    const bad = Object.entries(numbers).find(([, v]) => v !== undefined && Number.isNaN(v));
    if (bad) return setProblem(`“${bad[0]}” isn't a number. Use forms like 50000, 50k or 2.5M, or 8 for 8%.`);
    if (numbers.mrr === undefined || numbers.netBurn === undefined || numbers.cash === undefined) {
      return setProblem("MRR, monthly burn and cash are needed to work out runway.");
    }
    const competitors = form.competitors
      .filter((r) => r.name.trim() || r.pricingUrl.trim())
      .map((r) => ({
        name: r.name.trim(),
        pricingUrl: r.pricingUrl.trim(),
        ...(r.changelogUrl.trim() ? { changelogUrl: r.changelogUrl.trim() } : {}),
      }));
    if (competitors.length === 0) return setProblem("Add at least one competitor with its pricing page.");
    const input: CustomRunInput = {
      startup: {
        url: form.url.trim(),
        ...(form.name.trim() ? { name: form.name.trim() } : {}),
        mrr: numbers.mrr,
        netBurn: numbers.netBurn,
        cash: numbers.cash,
        ...(numbers.monthlyGrowth !== undefined ? { monthlyGrowth: numbers.monthlyGrowth } : {}),
        ...(numbers.monthlyChurn !== undefined ? { monthlyChurn: numbers.monthlyChurn } : {}),
        ...(numbers.grossMargin !== undefined ? { grossMargin: numbers.grossMargin } : {}),
        ...(numbers.pricePerSeat !== undefined ? { pricePerSeat: numbers.pricePerSeat } : {}),
      },
      competitors,
    };
    start(async () => {
      const result = await startCustomRun(input);
      if (result?.error) setProblem(result.error);
    });
  }

  const field = "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm";
  const label = "flex flex-col gap-1 text-sm";

  return (
    <form
      className="flex flex-col gap-5 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) submit();
      }}
    >
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-medium">Your startup</legend>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <label className={label}>
            Website
            <input required type="url" value={form.url} onChange={set("url")} placeholder="https://yourstartup.com" className={field} />
          </label>
          <label className={label}>
            Name <span className="text-xs text-muted">optional</span>
            <input value={form.name} onChange={set("name")} placeholder="From the site if blank" className={field} />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={label}>
            MRR
            <input required value={form.mrr} onChange={set("mrr")} placeholder="50k" inputMode="decimal" className={field} />
          </label>
          <label className={label}>
            Net burn a month
            <input required value={form.netBurn} onChange={set("netBurn")} placeholder="200k" inputMode="decimal" className={field} />
          </label>
          <label className={label}>
            Cash in the bank
            <input required value={form.cash} onChange={set("cash")} placeholder="2M" inputMode="decimal" className={field} />
          </label>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">More numbers (optional; defaults are labeled as assumed)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <label className={label}>
              Growth % / month
              <input value={form.growth} onChange={set("growth")} placeholder="5" inputMode="decimal" className={field} />
            </label>
            <label className={label}>
              Churn % / month
              <input value={form.churn} onChange={set("churn")} placeholder="2" inputMode="decimal" className={field} />
            </label>
            <label className={label}>
              Gross margin %
              <input value={form.margin} onChange={set("margin")} placeholder="60" inputMode="decimal" className={field} />
            </label>
            <label className={label}>
              Price per seat
              <input value={form.price} onChange={set("price")} placeholder="From the site" inputMode="decimal" className={field} />
            </label>
          </div>
          <p className="mt-2 text-xs text-muted">Growth is new MRR growth before churn.</p>
        </details>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-medium">Your competitors</legend>
        {form.competitors.map((row, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1.5fr_1.5fr_auto] sm:items-end">
            <label className={label}>
              {i === 0 && "Name"}
              <input value={row.name} onChange={setRow(i, "name")} placeholder="Otter.ai" aria-label={`Competitor ${i + 1} name`} className={field} />
            </label>
            <label className={label}>
              {i === 0 && "Pricing page"}
              <input type="url" value={row.pricingUrl} onChange={setRow(i, "pricingUrl")} placeholder="https://otter.ai/pricing" aria-label={`Competitor ${i + 1} pricing page`} className={field} />
            </label>
            <label className={label}>
              {i === 0 && (
                <span>
                  Changelog <span className="text-xs text-muted">optional</span>
                </span>
              )}
              <input type="url" value={row.changelogUrl} onChange={setRow(i, "changelogUrl")} placeholder="https://…/changelog" aria-label={`Competitor ${i + 1} changelog`} className={field} />
            </label>
            <button
              type="button"
              aria-label={`Remove competitor ${i + 1}`}
              disabled={form.competitors.length === 1}
              onClick={() => setForm({ ...form, competitors: form.competitors.filter((_, j) => j !== i) })}
              className="cursor-pointer rounded-lg px-2 py-2 text-sm text-muted disabled:opacity-30"
            >
              ✕
            </button>
          </div>
        ))}
        {form.competitors.length < 5 && (
          <button
            type="button"
            onClick={() => setForm({ ...form, competitors: [...form.competitors, { ...EMPTY_ROW }] })}
            className="self-start cursor-pointer text-sm underline underline-offset-4"
          >
            + Add a competitor
          </button>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="cursor-pointer rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Starting…" : "Run the radar for my startup"}
        </button>
        <p className="text-xs text-muted">
          A one-off run: it reads these pages and the last 14 days of news, and nothing is added to the weekly history.
        </p>
      </div>
      {problem && <p role="alert" className="text-sm text-neg">{problem}</p>}
    </form>
  );
}
