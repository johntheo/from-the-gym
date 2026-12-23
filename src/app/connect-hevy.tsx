"use client";

import { track } from "@vercel/analytics";
import type { ComponentProps } from "react";

/**
 * A "Connect Hevy" link, counted as connect_hevy_click with where it was tapped: the tape on the signed-out home, the
 * menu row or the Reconnect tape. A plain <a>: /oauth/connect is a route, not a page.
 */
export const ConnectHevy = ({ source, className = "tape", children = "Connect Hevy", ...rest }: { source: "home" | "menu" | "reconnect" } & ComponentProps<"a">) => (
  <a {...rest} className={className} href="/oauth/connect" onClick={() => track("connect_hevy_click", { source })}>
    {children}
  </a>
);
