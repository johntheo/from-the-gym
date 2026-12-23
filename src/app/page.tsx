import { cookies } from "next/headers";
import { Suspense } from "react";
import { getLifter } from "@/lib/hevy-oauth";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

const ERRORS: Record<string, string> = {
  denied: "You didn't connect Hevy. Nothing was saved.",
  state: "That sign-in link expired. Try connecting again.",
  hevy: "Hevy didn't let us in. Try connecting again.",
};

async function Connection({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const lifterId = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const lifter = lifterId ? await getLifter(lifterId) : null;
  const error = ERRORS[(await searchParams).error ?? ""];

  if (!lifter) {
    return (
      <>
        {error && <p role="alert">{error}</p>}
        <a href="/oauth/connect">Connect Hevy</a>
      </>
    );
  }
  return (
    <>
      <p>Connected as {lifter.username}.</p>
      <form action="/oauth/disconnect" method="post">
        <button type="submit">Disconnect &amp; delete everything</button>
      </form>
    </>
  );
}

export default function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <main>
      <h1>From the Gym</h1>
      <p>Your gym keeps a diary about you.</p>
      <Suspense>
        <Connection searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
