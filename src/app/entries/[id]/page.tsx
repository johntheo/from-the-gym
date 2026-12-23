import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CardActions } from "@/cards/card-actions";
import { db } from "@/db";
import { entries } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { nameOf } from "../../logbook-view";

type Params = Promise<{ id: string }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: "A page from your diary · From the Gym" };

// The card is a 1:1 PNG: paper-and-locker placeholder of the same shape while it renders.
const cardBox = { width: "100%", height: "auto", aspectRatio: "1 / 1", display: "block", background: "var(--locker)", borderRadius: "var(--radius)" };

// Página do diário: one saved entry as its 1:1 card, with share and downloads.
async function Entry({ params }: { params: Params }) {
  const { id } = await params;
  const lifterId = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!lifterId || !UUID.test(id)) notFound();
  const [entry] = await db
    .select({ id: entries.id, text: entries.text, character: entries.character, createdAt: entries.createdAt })
    .from(entries)
    .where(and(eq(entries.id, id), eq(entries.lifterId, lifterId)))
    .limit(1);
  if (!entry) notFound();
  // Same UTC date as the card (src/cards/card.tsx).
  const day = entry.createdAt.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  return (
    <>
      <h1>Page from {day}</h1>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private, per-lifter PNG route; next/image would proxy and cache it */}
      <img src={`/entries/${entry.id}/card/1x1`} width={1080} height={1080} alt={`${nameOf(entry.character)}: ${entry.text}`} style={cardBox} />
      <CardActions entryId={entry.id} />
    </>
  );
}

export default function EntryPage({ params }: { params: Params }) {
  return (
    <main style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
      <Suspense fallback={<div aria-busy="true" aria-label="Loading your diary page" style={cardBox} />}>
        <Entry params={params} />
      </Suspense>
      <Link href="/" style={{ alignSelf: "flex-start", minWidth: "var(--tap)" }}>
        Back to your Logbook
      </Link>
    </main>
  );
}
