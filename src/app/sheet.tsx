"use client";

import { track } from "@vercel/analytics";
import { useId, useRef, useState, type ReactNode } from "react";

/**
 * A button that opens a modal sheet (native <dialog>): focus goes to its title, Esc closes it, and so does a tap on the scrim;
 * on close focus goes back to the button. `lazy` mounts the contents only while open (the share sheet renders a PNG). `event` is tracked on each open.
 */
export function Sheet({ title, label, buttonClass, button, lazy, event, children }: { title: string; label?: string; buttonClass?: string; button: ReactNode; lazy?: boolean; event?: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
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
          setOpen(false);
          trigger.current?.focus();
        }}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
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
