"use client";

import { track } from "@vercel/analytics";

/** The "Connect Hevy" tape on the signed-out home. A plain <a>: /oauth/connect is a route, not a page. */
export const ConnectHevy = () => (
  <a className="tape" href="/oauth/connect" onClick={() => track("connect_hevy_click")}>
    Connect Hevy
  </a>
);
