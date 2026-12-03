const CACHE = 'remember-v207';

async function precache() {
    const c = await caches.open(CACHE);
    const res = await fetch('./index.html', { cache: 'no-store' });
    const html = await res.clone().text();
    await c.put('./index.html', res);
    const urls = new Set(['./manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']);
    (html.match(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g) || []).forEach((m) => urls.add(m.split('"')[1]));
    for (const u of [...urls]) {
        if (!u.endsWith('.css')) continue;
        const t = await (await fetch(u)).text();
        (t.match(/url\(([^)]+\.woff2)\)/g) || []).forEach((m) => {
            const f = m.slice(4, -1).replace(/['"]/g, '');
            urls.add(new URL(f, new URL(u, self.location.href)).pathname.replace(new URL('./', self.location.href).pathname, './'));
        });
    }
    await Promise.all([...urls].map((u) => c.add(u).catch(() => {})));
}

self.addEventListener('install', (e) => {
    e.waitUntil(precache().then(() => self.skipWaiting(), () => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    if (e.request.method !== 'GET') return;

    // Pages: network first so app updates reach installed copies immediately;
    // fall back to cache when offline.
    if (e.request.mode === 'navigate' || e.request.destination === 'document') {
        e.respondWith(
            fetch(e.request, { cache: 'no-store' }).then((res) => {
                if (res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE).then((c) => c.put('./index.html', copy));
                }
                return res;
            }).catch(() => caches.match('./index.html'))
        );
        return;
    }

    // Static assets (hashed JS/CSS, icons, manifest): cache first, then network.
    e.respondWith(
        caches.match(e.request, { ignoreSearch: true }).then((hit) => {
            if (hit) return hit;
            return fetch(e.request).then((res) => {
                if (res.ok && new URL(e.request.url).origin === location.origin) {
                    const copy = res.clone();
                    caches.open(CACHE).then((c) => c.put(e.request, copy));
                }
                return res;
            });
        })
    );
});
