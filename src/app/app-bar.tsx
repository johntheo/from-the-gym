import Link from "next/link";
import type { ReactNode } from "react";
import { Sheet } from "./sheet";

/**
 * The bar on top of every page: the mark and wordmark (link home) and the menu, a sheet with `menu` inside.
 * `newNotes` puts a tape dot on the menu button. `back` swaps the logo for a back arrow and a title (the Notes page).
 */
export function AppBar({ menu, menuTitle = "Your locker", newNotes = 0, back }: { menu?: ReactNode; menuTitle?: string; newNotes?: number; back?: { href: string; title: string } }) {
  return (
    <header className="appbar">
      {back ? (
        <>
          <Link href={back.href} className="back" aria-label="Back">
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 12H5M11 5l-7 7 7 7" />
            </svg>
          </Link>
          <h1 className="bar-title">{back.title}</h1>
        </>
      ) : (
        <Link href="/" className="brand">
          {/* Mark from public/ (brand assets on main); the wordmark is the hand font, the name is the link text. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a 34px static SVG */}
          <img src="/favicon.svg" width={34} height={34} alt="" />
          <span>From the Gym</span>
        </Link>
      )}
      {menu && (
        <Sheet
          title={menuTitle}
          buttonClass={newNotes ? "menu dot" : "menu"}
          label={newNotes ? `Menu, ${newNotes} new ${newNotes === 1 ? "note" : "notes"}` : "Menu"}
          button={
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M7 17h13" />
            </svg>
          }
        >
          {menu}
        </Sheet>
      )}
    </header>
  );
}

/** One row of a menu sheet: a link with a title, an optional line under it, and an optional badge. */
export function MenuLink({ href, title, sub, badge, plain }: { href: string; title: string; sub?: string; badge?: string; plain?: boolean }) {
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
  // OAuth and other non-page routes go through a plain <a>.
  return plain ? (
    <a className="row" href={href}>
      {body}
    </a>
  ) : (
    <Link className="row" href={href}>
      {body}
    </Link>
  );
}
