// 오프라인 동작용 서비스 워커
// - 페이지(HTML): 네트워크 우선, 실패하면 캐시 (새 버전 배포가 바로 보이도록)
// - 그 밖의 같은 출처 파일(JS·CSS·글꼴·아이콘): 캐시 우선 + 뒤에서 갱신
const CACHE = 'winter-study-__BUILD__';
const B = '__BASE__';
const CORE = [B, `${B}index.html`, `${B}manifest.webmanifest`, `${B}fonts/goorm-sans-bold.woff2`, `${B}fonts/SUIT-Regular.woff2`, `${B}fonts/SUIT-SemiBold.woff2`, `${B}icons/icon-192.png`];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(async (c) => {
        await c.addAll(CORE);
        // 빌드된 JS·CSS도 미리 담기: index.html에 걸린 파일 + 지연 로딩 화면들
        const html = await (await fetch(`${B}index.html`, { cache: 'no-store' })).text();
        const assets = [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)].map((m) => m[1]);
        const res = await fetch(`${B}asset-manifest.json`, { cache: 'no-store' }).catch(() => null);
        const extra = res && res.ok ? await res.json() : [];
        await c.addAll([...new Set([...assets, ...extra])]);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 매일 바뀌는 대학 상세 조사·업데이트 시각: 네트워크 우선, 끊기면 캐시
  if (url.pathname.startsWith(`${B}univinfo/`) || url.pathname === `${B}univ-updates.json`) {
    e.respondWith(
      fetch(req)
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
        .catch(async () => (await caches.match(req)) ?? Response.error()),
    );
    return;
  }

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(`${B}index.html`, copy)); return res; })
        .catch(() => caches.match(`${B}index.html`)),
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    }),
  );
});
