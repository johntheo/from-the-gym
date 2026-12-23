/**
 * Destructive action with a confirmation step. The first press only opens the warning
 * (native <details>: keyboard and screen readers get it for free, works without JS);
 * the POST button lives inside, so nothing is deleted by a single tap.
 */
export function ConfirmDelete({ action, label, warning, confirm }: { action: string; label: string; warning: string; confirm: string }) {
  return (
    <details className="confirm">
      <summary className="danger">{label}</summary>
      <p>{warning}</p>
      <form action={action} method="post">
        <button type="submit" className="danger">{confirm}</button>
      </form>
      <p className="muted">Changed your mind? Press &ldquo;{label}&rdquo; again to close.</p>
    </details>
  );
}
