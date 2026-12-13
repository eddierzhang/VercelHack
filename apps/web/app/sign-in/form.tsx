"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "@/app/actions";

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, null);
  const next = useSearchParams().get("next") ?? "/";
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        Passcode
        <input
          name="passcode"
          type="password"
          required
          autoComplete="current-password"
          aria-describedby={state?.error ? "sign-in-error" : undefined}
          className="rounded-lg border border-border bg-transparent px-3 py-2 font-normal"
        />
      </label>
      {state?.error && (
        <p id="sign-in-error" role="alert" className="text-sm text-neg">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="cursor-pointer self-start rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60">
        {pending ? "Checking…" : "Sign in"}
      </button>
    </form>
  );
}
