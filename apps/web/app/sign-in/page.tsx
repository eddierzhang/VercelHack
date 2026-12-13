import { Suspense } from "react";
import Link from "next/link";
import { SignInForm } from "./form";

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-16">
      <h1 className="text-2xl font-bold tracking-tight">Sign in to see your runway</h1>
      <p className="text-sm text-muted">
        Your company&apos;s numbers and your competitor watchlist are private. Enter the passcode your team shares.
      </p>
      <Suspense>
        <SignInForm />
      </Suspense>
      <p className="text-sm">
        Not set up yet?{" "}
        <Link className="underline underline-offset-4" href="/briefs/sample">
          See a brief with sample data
        </Link>
        , no sign-in needed.
      </p>
    </main>
  );
}
