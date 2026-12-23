/**
 * Destructive action with a confirmation step. The first press only opens the warning
 * (native <details>: keyboard and screen readers get it for free, works without JS);
 * the POST button lives inside, so nothing is deleted by a single tap.
 * name="danger" makes the details an exclusive group: only one warning open at a time.
 */
export function ConfirmDelete({ action, label, warning, confirm }: { action: string; label: string; warning: string; confirm: string }) {
  return (
    <details className="confirm" name="danger">
      {/* Open, the summary reads "Cancel"; display:none keeps the hidden label out of the accessible name. */}
      <summary className="danger">
        <span className="if-closed">{label}</span>
        <span className="if-open">Cancel</span>
      </summary>
      <p>{warning}</p>
      <form action={action} method="post">
        <button type="submit" className="danger">{confirm}</button>
      </form>
    </details>
  );
}
