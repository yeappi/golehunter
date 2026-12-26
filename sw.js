// 通知を受け取るだけ。画面のファイルは溜めない（古い版が残らないように）
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* 中身がなくても、何か出さないと止められる */ }
  e.waitUntil(self.registration.showNotification(d.title || 'golehunter', { body: d.body || '', tag: d.tag, icon: 'icons/192.png', badge: 'icons/192.png', data: { open: d.open || '' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const open = e.notification.data?.open || '';
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (list[0]) { list[0].postMessage({ open }); return list[0].focus(); }
    return self.clients.openWindow(`/?open=${encodeURIComponent(open)}`);
  })());
});
