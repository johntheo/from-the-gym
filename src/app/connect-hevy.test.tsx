import { track } from "@vercel/analytics";
import { expect, it, vi } from "vitest";
import { ConnectHevy } from "./connect-hevy";

vi.mock("@vercel/analytics", () => ({ track: vi.fn() }));

it("Connect Hevy vai para /oauth/connect e conta connect_hevy_click, sem propriedades", () => {
  const a = ConnectHevy();
  expect(a.props.href).toBe("/oauth/connect");
  a.props.onClick();
  expect(vi.mocked(track).mock.calls).toEqual([["connect_hevy_click"]]);
});
