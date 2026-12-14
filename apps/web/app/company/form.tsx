"use client";

import { useActionState, useTransition } from "react";
import type { Profile } from "@engine/schemas";
import { COMPANY_FIELDS, formValue } from "@/lib/company-input";
import * as f from "@/lib/format";
import { resetCompany, saveCompany } from "./actions";

export function CompanyForm({ profile, custom }: { profile: Profile; custom: boolean }) {
  const [state, action, pending] = useActionState(saveCompany, null);
  const [resetting, startReset] = useTransition();
  const input = "rounded-lg border border-border bg-transparent px-3 py-2 font-normal";
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4" aria-describedby={state?.error ? "company-error" : undefined}>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Company name
          <input name="name" required maxLength={80} defaultValue={state?.typed?.name ?? (custom ? profile.name : "")} placeholder={profile.name} className={input} />
        </label>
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
                defaultValue={state?.typed?.[field.name] ?? formValue(profile, field.name, field.unit)}
                aria-describedby={`${field.name}-help`}
                className={input}
              />
              <span id={`${field.name}-help`} className="text-xs font-normal text-muted">{field.help}</span>
            </label>
          ))}
        </div>
        {state?.error && (
          <p id="company-error" role="alert" className="text-sm text-neg">{state.error}</p>
        )}
        {state?.saved && (
          <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm font-medium" data-testid="company-saved">
            Saved. {state.saved.name}&apos;s baseline runway is {f.months(state.saved.runway)}. Your next run uses these numbers.
          </p>
        )}
        <button type="submit" disabled={pending} className="cursor-pointer self-start rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60">
          {pending ? "Saving…" : "Save my numbers"}
        </button>
      </form>
      {custom && (
        <button
          type="button"
          disabled={resetting}
          className="cursor-pointer self-start text-sm underline underline-offset-4 disabled:opacity-60"
          onClick={() =>
            startReset(async () => {
              await resetCompany();
              // A full reload, so the fields and messages start again from the sample company.
              window.location.assign("/company");
            })
          }
        >
          Go back to the sample company
        </button>
      )}
    </div>
  );
}
