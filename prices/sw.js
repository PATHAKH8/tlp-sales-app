/* TL Pathak Price Book — receives rates shared from WhatsApp (Android "Share" → TL Pathak Price Book).
   The shared text and pictures are kept for a moment in a cache, then the page reads them. */
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'POST' || !u.pathname.endsWith('/share-target')) return;
  e.respondWith((async () => {
    try {
      const f = await e.request.formData(), c = await caches.open('pb-share');
      const text = [f.get('title'), f.get('text'), f.get('url')].filter(Boolean).join('\n');
      await c.put('text', new Response(text));
      const files = f.getAll('images').filter(x => x && x.size);
      await c.put('count', new Response(String(files.length)));
      for (let i = 0; i < files.length; i++) await c.put('img' + i, new Response(files[i], { headers: { 'Content-Type': files[i].type || 'image/jpeg' } }));
    } catch (err) {}
    return Response.redirect(new URL('./?share=1#add', self.registration.scope).href, 303);
  })());
});
