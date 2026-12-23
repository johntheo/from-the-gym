import Link from "next/link";
import type { ReactNode } from "react";
import lockup from "../../brand/logo-lockup-horizontal-on-dark.svg";
import { ConnectHevy } from "./connect-hevy";
import { Sheet } from "./sheet";

/**
 * The bar on top of every page: the mark and wordmark (link home), the `bell` (signed in) and the menu, a sheet with `menu` inside.
 * `back`: a page under the Logbook gets the back arrow before the mark (layout A's back bar), labelled with where it goes.
 */
export function AppBar({ menu, menuTitle = "Your locker", bell, back }: { menu?: ReactNode; menuTitle?: string; bell?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="appbar">
      {back && (
        <Link href={back.href} className="back" aria-label={back.label}>
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 12.2C14.6 11.8 9.6 12.3 4.4 12M10.2 5.8L4.2 12l6.2 6.2" />
          </svg>
        </Link>
      )}
      <Link href="/" className="brand">
        {/* The brand's lockup for dark backgrounds (docs/brand/README.md): the mark at ~34px and the wordmark in paper. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG, nothing for next/image to optimize */}
        <img src={lockup.src} width={158} height={38} alt="From the Gym" />
      </Link>
      <span className="bar-actions">
        {bell}
        {menu && (
          <Sheet
            title={menuTitle}
            buttonClass="menu"
            label="Menu"
            button={
              <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 7h16M4 12h16M7 17h13" />
              </svg>
            }
          >
            {menu}
          </Sheet>
        )}
      </span>
    </header>
  );
}

/** One row of a menu sheet: a link with a title, an optional line under it, and an optional badge. */
export function MenuLink({ href, title, sub, badge, connect }: { href: string; title: string; sub?: string; badge?: string; connect?: boolean }) {
  const body = (
    <>
      <span className="row-text">
        <span className="row-title">{title}</span>
        {sub && <span className="row-sub">{sub}</span>}
      </span>
      {badge && <span className="badge">{badge}</span>}
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </>
  );
  // Connect Hevy (OAuth, a route) goes through a plain <a>. `replace` swaps the open sheet's history entry for the new page, so Back leaves in one step
  // (`data-replace` does the same for the plain <a>, in Sheet).
  return connect ? (
    <ConnectHevy source="menu" className="row" data-replace>
      {body}
    </ConnectHevy>
  ) : (
    <Link className="row" href={href} replace>
      {body}
    </Link>
  );
}

/** Logged out, the menu: the way in, the example and Privacy. */
export const OutMenu = () => (
  <>
    <nav aria-label="From the Gym">
      <MenuLink connect href="/oauth/connect" title="Connect Hevy" sub="Read-only. We never change your workouts unless you ask." />
      <MenuLink href="/example" title="Read an example diary" />
      <MenuLink href="/privacy" title="Privacy" />
    </nav>
    {/* Text only, no Hevy logo (Developer Terms). Shown in the app, never on the cards. */}
    <p className="muted fine">Works with Hevy. Not made by Hevy.</p>
  </>
);
