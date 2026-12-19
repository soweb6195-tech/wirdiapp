// Service worker de WirdiApp : seulement les notifications. Il ne garde rien
// en cache, pour que chaque mise à jour arrive tout de suite.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { corps: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titre || "WirdiApp", {
    body: d.corps || "C'est l'heure de ton wird.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: d.tag || "wirdi",
    renotify: true,
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const tous = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of tous) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow("/");
  })());
});
