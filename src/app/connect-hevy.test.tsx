import { track } from "@vercel/analytics";
import { expect, it, vi } from "vitest";
import { ConnectHevy } from "./connect-hevy";

vi.mock("@vercel/analytics", () => ({ track: vi.fn() }));

it("Connect Hevy vai para /oauth/connect e conta connect_hevy_click só com a origem do toque", () => {
  const home = ConnectHevy({ source: "home" });
  expect(home.props).toMatchObject({ href: "/oauth/connect", className: "tape", children: "Connect Hevy" });
  home.props.onClick();
  const menu = ConnectHevy({ source: "menu", className: "row", "data-replace": true, children: "x" } as Parameters<typeof ConnectHevy>[0]);
  expect(menu.props).toMatchObject({ href: "/oauth/connect", className: "row", "data-replace": true });
  menu.props.onClick();
  ConnectHevy({ source: "reconnect", children: "Reconnect Hevy" }).props.onClick();
  expect(vi.mocked(track).mock.calls).toEqual([
    ["connect_hevy_click", { source: "home" }],
    ["connect_hevy_click", { source: "menu" }],
    ["connect_hevy_click", { source: "reconnect" }],
  ]);
});
