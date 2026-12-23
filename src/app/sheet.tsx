"use client";

import { track } from "@vercel/analytics";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * A button that opens a modal sheet (native <dialog>): focus goes to its title, Esc closes it, and so does a tap on the scrim;
 * on close focus goes back to the button. `lazy` mounts the contents only while open (the share sheet renders a PNG). `event` is tracked on each open.
 * The browser's Back closes it (an extra history entry while open). A link inside closes it before navigating, and so does
 * leaving the route: Next keeps the old page hidden (Activity), and a modal left open there made the next page inert (QA 40).
 */
export function Sheet({ title, label, buttonClass, button, lazy, event, children }: { title: string; label?: string; buttonClass?: string; button: ReactNode; lazy?: boolean; event?: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  // How it's closing: Back already popped our history entry; a link click leaves it behind, and the menu's <Link replace> swaps it for the new page.
  const closing = useRef<"back" | "link" | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    const d = dialog.current;
    return () => d?.close();
  }, []);
  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      if (history.state?.ftgSheet === id) return;
      closing.current = "back";
      dialog.current?.close();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open, id]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={buttonClass}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        onClick={() => {
          setOpen(true);
          if (event) track(event);
          dialog.current?.showModal();
          history.pushState({ ftgSheet: id }, "");
          heading.current?.focus();
        }}
      >
        {button}
      </button>
      {/* The body fills the dialog, so a click whose target is the dialog itself landed on the scrim (::backdrop). */}
      <dialog
        ref={dialog}
        className="sheet"
        aria-labelledby={id}
        onClose={() => {
          if (!closing.current && history.state?.ftgSheet === id) history.back();
          const leaving = closing.current === "link";
          closing.current = null;
          setOpen(false);
          if (!leaving) trigger.current?.focus();
        }}
        onClick={(e) => {
          // A download stays on the page, so the sheet stays open (the share sheet's card downloads).
          const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]:not([download])");
          if (link) closing.current = "link";
          // A plain <a> leaving the app (OAuth) can't <Link replace>: replace the sheet's entry by hand, or Back from Hevy lands on it.
          if (link?.dataset.replace !== undefined && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
            e.preventDefault();
            location.replace(link.href);
          }
          if (e.target === e.currentTarget || closing.current === "link") dialog.current?.close();
        }}
      >
        <div className="sheet-body">
          <div className="sheet-head">
            <h2 id={id} ref={heading} tabIndex={-1}>
              {title}
            </h2>
            <button type="button" className="close" aria-label="Close" onClick={() => dialog.current?.close()}>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M5 5l14 14M19 5L5 19" />
              </svg>
            </button>
          </div>
          {(!lazy || open) && children}
        </div>
      </dialog>
    </>
  );
}
