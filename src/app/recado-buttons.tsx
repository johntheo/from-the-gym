"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

type Push = "loading" | "unsupported" | "off" | "denied" | "on";

// pushManager.subscribe wants the VAPID key as bytes (Safari doesn't take the base64url string).
const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** "Let your gym text you" and the demo "Send me a recado now". Shown after the first Logbook. */
export function RecadoButtons() {
  const router = useRouter();
  const [push, setPush] = useState<Push>("loading");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    // iPhone: no PushManager until the page is opened from the Home Screen.
    (async (): Promise<Push> => {
      if (!KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
      const sub = await (await navigator.serviceWorker.register("/sw.js")).pushManager.getSubscription();
      return sub ? "on" : Notification.permission === "denied" ? "denied" : "off";
    })().then(setPush, () => setPush("unsupported"));
  }, []);

  async function letGymText() {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setPush("denied");
      const reg = await navigator.serviceWorker.ready;
      const subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(KEY) });
      const res = await post("/push/subscribe", { subscription, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if (!res.ok) throw new Error(String(res.status));
      setPush("on");
    } catch {
      setStatus("Your gym couldn't get your number. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendNow() {
    setBusy(true);
    setStatus("");
    try {
      const res = await post("/push/recado", {});
      if (res.status === 429) return setStatus("Give your gym a moment. It just wrote to you.");
      if (!res.ok) throw new Error(String(res.status));
      setStatus(push === "on" ? "Sent. Check your notifications." : "Left in your notes below.");
      router.refresh();
    } catch {
      setStatus("Your gym couldn't write right now. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="recado-actions">
      {push === "off" && (
        <button type="button" className="tape" onClick={letGymText} disabled={busy}>
          Let your gym text you
        </button>
      )}
      <button type="button" onClick={sendNow} disabled={busy}>
        Send me a recado now
      </button>
      <p className="muted" role="status">
        {status ||
          {
            loading: "",
            off: "",
            on: "Your gym can text you now. Never between 10 pm and 8 am.",
            denied: "Notifications are blocked for this site. Your notes still land here.",
            unsupported: "On iPhone, add this page to your Home Screen (Share, then Add to Home Screen) and open it from there to get texts.",
          }[push]}
      </p>
    </div>
  );
}
