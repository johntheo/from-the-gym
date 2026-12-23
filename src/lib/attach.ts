/** Why "Add to my Hevy workout" is off for this page, or null when it can go on its workout. Shared by the route and the page. */
// A page whose upload timed out (attachPendingMedia set) stays on: the route checks Hevy before anything else.
export function attachOff(entry: { workoutId: string | null; attachedAt: Date | null; attachPendingMedia: number | null }): string | null {
  if (!entry.workoutId) return "This page isn't from one workout, so it can't go on one. Pages written after a workout can.";
  if (entry.attachedAt && entry.attachPendingMedia === null) return "This page is already on your Hevy workout.";
  return null;
}
