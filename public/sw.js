// Service worker: only shows recados (Web Push). No offline cache.
self.addEventListener("push", (event) => {
  const { title, body, url } = event.data ? event.data.json() : {};
  // iOS drops the subscription if a push doesn't show a notification, so always show one.
  // tag: a new recado replaces the old one instead of piling up.
  event.waitUntil(
    self.registration.showNotification(title || "From the Gym", { body, icon: "/icon-192.png", badge: "/badge-72.png", tag: "recado", data: { url: url || "/" } }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Pushes sent before the diary by day said /notes: next.config redirects it home.
  const url = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
      const w = ws[0];
      if (!w) return self.clients.openWindow(url);
      // navigate() only works on windows this worker controls; otherwise just focus.
      return (w.navigate ? w.navigate(url).catch(() => w) : Promise.resolve(w)).then((c) => (c || w).focus());
    }),
  );
});
