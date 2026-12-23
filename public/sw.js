// Service worker: only shows recados (Web Push). No offline cache.
self.addEventListener("push", (event) => {
  const { title, body } = event.data ? event.data.json() : {};
  // iOS drops the subscription if a push doesn't show a notification, so always show one.
  event.waitUntil(self.registration.showNotification(title || "From the Gym", { body, icon: "/icon-192.png" }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => (ws[0] ? ws[0].focus() : self.clients.openWindow("/"))),
  );
});
