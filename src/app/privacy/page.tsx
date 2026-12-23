import type { Metadata } from "next";
import Link from "next/link";
import { AppBar } from "../app-bar";
import { INACTIVE_DAYS, TOKEN_FAILED_DAYS, WEBHOOK_ID_DAYS } from "@/lib/retention";

export const metadata: Metadata = {
  title: "Privacy · From the Gym",
  description: "What From the Gym keeps, why, and how to delete it.",
};

export default function Privacy() {
  return (
    <>
    <AppBar />
    <main className="paper">
      <h1>Privacy</h1>
      <p>
        From the Gym is an independent app. It is not made or endorsed by Hevy. This page says what we keep, why, and how
        to delete it.
      </p>

      <h2>What we keep</h2>
      <ul>
        <li>
          <strong>A copy of your Hevy workouts and exercises.</strong> We use it only to work out the numbers the diary
          quotes, like &ldquo;0 of 212 sets were legs&rdquo;. There is no history screen, and nobody else sees it.
        </li>
        <li>Your Hevy username and your Hevy login tokens, encrypted, so we can read your workouts.</li>
        <li>The facts we already used, the diary entries and notes we wrote you (and which ones you read), your push notification settings and your time zone, so each note lands on the right day.</li>
        <li>The IDs of workouts Hevy tells us about, for {WEBHOOK_ID_DAYS} days, so we don&rsquo;t write about the same workout twice.</li>
      </ul>
      <p>
        We only use the data of the person who connected their Hevy account. We never combine it with other people&rsquo;s
        data, never use it to train AI, never sell it, and never post it anywhere unless you choose to.
      </p>

      <h2>Who else sees what</h2>
      <ul>
        <li>
          <strong>AI:</strong> to write the diary we send OpenRouter and Anthropic (the maker of Claude) only short facts,
          like &ldquo;0 of 212 sets were legs&rdquo;, with Hevy&rsquo;s standard exercise names. Never your workouts, the
          titles or names you typed, your name or your Hevy login.
        </li>
        <li>
          <strong>Hevy:</strong> if you tap &ldquo;Add to my Hevy workout&rdquo;, the card is saved in your Hevy account. It
          stays there under Hevy&rsquo;s rules, even if you delete From the Gym. You can remove it in Hevy.
        </li>
        <li>
          <strong>Hosting:</strong> the app runs on Vercel and the data lives in a Neon database.
        </li>
        <li>
          <strong>Analytics:</strong> we use Vercel Web Analytics. It sets no cookies, doesn&rsquo;t follow you across
          sites, and only shows us totals, like how many pages were shared. It counts page visits and a few taps (Connect,
          Share, Download, Add to Hevy, texts on or off, Erase and Disconnect). Those counts never carry your name, your
          Hevy username, your workouts or anything the diary wrote.
        </li>
      </ul>

      <h2>How to delete it</h2>
      <ul>
        <li>
          <strong>Erase my data</strong> deletes your workouts copy and everything we wrote, and keeps Hevy connected. Only
          workouts you log after that come back.
        </li>
        <li>
          <strong>Disconnect &amp; delete everything</strong> deletes your account here and all of its data, right away.
        </li>
        <li>
          If you stop opening the app for {INACTIVE_DAYS} days, we delete everything. If Hevy stops accepting your login,
          we delete everything {TOKEN_FAILED_DAYS} days later.
        </li>
      </ul>

      <p>
        <Link href="/">Back to From the Gym</Link>
      </p>
    </main>
    </>
  );
}
