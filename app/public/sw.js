// Reavers app service worker: phone notifications only (votes opening, meetings, membership approved). It caches nothing, so the app
// is always the latest version. Pushes are sent by BuhurtOS to devices registered with register_push_device (src/data/push.ts).
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { /* not JSON */ }
  event.waitUntil(self.registration.showNotification(data.title || 'Red Deer Reavers', {
    body: data.body || '',
    tag: data.tag || 'red-deer-reavers',
    icon: new URL('icon-192.png', self.registration.scope).href,
    data: { url: data.route || self.registration.scope }
  }));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (wins) {
    for (var i = 0; i < wins.length; i++) {
      if (wins[i].url.indexOf(self.registration.scope) === 0 && 'focus' in wins[i]) { wins[i].navigate(url); return wins[i].focus(); }
    }
    return self.clients.openWindow ? self.clients.openWindow(url) : null;
  }));
});
