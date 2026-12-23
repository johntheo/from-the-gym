import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CardActions } from "@/cards/card-actions";
import { db } from "@/db";
import { entries } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

type Params = Promise<{ id: string }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Página do diário: one saved entry as its 1:1 card, with download and share.
async function Entry({ params }: { params: Params }) {
  const { id } = await params;
  const lifterId = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!lifterId || !UUID.test(id)) notFound();
  const [entry] = await db.select({ id: entries.id }).from(entries).where(and(eq(entries.id, id), eq(entries.lifterId, lifterId))).limit(1);
  if (!entry) notFound();
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private, per-lifter PNG route; next/image would proxy and cache it */}
      <img src={`/entries/${entry.id}/card/1x1`} width={1080} height={1080} alt="Your diary page" style={{ width: "100%", height: "auto", display: "block" }} />
      <CardActions entryId={entry.id} />
    </>
  );
}

export default function EntryPage({ params }: { params: Params }) {
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "24px 16px", display: "flex", flexDirection: "column", gap: 20 }}>
      <Suspense>
        <Entry params={params} />
      </Suspense>
      <Link href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, alignSelf: "flex-start", color: "#1D2A4A" }}>
        Back
      </Link>
    </main>
  );
}
