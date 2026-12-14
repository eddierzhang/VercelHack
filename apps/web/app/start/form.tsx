"use client";

import { useActionState } from "react";
import type { Profile } from "@engine/schemas";
import { COMPANY_FIELDS, formValue } from "@/lib/company-input";
import { beginDemo } from "./actions";

/** `example` only supplies starting values for the number fields, so the form is quick to finish. */
export function StartForm({ example }: { example: Profile }) {
  const [state, action, pending] = useActionState(beginDemo, null);
  const input = "rounded-lg border border-border bg-transparent px-3 py-2 font-normal";
  return (
    <form action={action} className="flex flex-col gap-5" aria-describedby={state?.error ? "start-error" : undefined}>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Company name
        <input name="name" required maxLength={80} defaultValue={state?.typed.name ?? ""} placeholder="Acme AI" className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        What does your business do?
        <textarea
          name="description"
          required
          minLength={10}
          maxLength={300}
          rows={3}
          defaultValue={state?.typed.description ?? ""}
          placeholder="For example: AI contract review for small law firms, sold per seat."
          className={input}
        />
        <span className="text-xs font-normal text-muted">A sentence or two: what you sell, and to whom. Your competitors are chosen from this.</span>
      </label>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">Your numbers</legend>
        <p className="text-xs text-muted">These start as example figures. Replace them with your own; the runway in your brief is worked out from them.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {COMPANY_FIELDS.map((field) => (
            <label key={field.name} className="flex flex-col gap-1 text-sm font-medium">
              <span>
                {field.label} <span className="font-normal text-muted">({field.unit === "pct" ? "%" : "US dollars"})</span>
              </span>
              <input
                name={field.name}
                required
                inputMode="decimal"
                defaultValue={state?.typed[field.name] ?? formValue(example, field.name, field.unit)}
                aria-describedby={`${field.name}-help`}
                className={input}
              />
              <span id={`${field.name}-help`} className="text-xs font-normal text-muted">{field.help}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {state?.error && <p id="start-error" role="alert" className="text-sm text-neg">{state.error}</p>}
      <button type="submit" disabled={pending} className="cursor-pointer self-start rounded-lg bg-foreground px-5 py-2.5 font-medium text-background disabled:opacity-60">
        {pending ? "Starting…" : "Find my competitors"}
      </button>
    </form>
  );
}
