/* ================================================================
   sw.js ― オフラインで使えるようにするプログラム（サービスワーカー）
   ----------------------------------------------------------------
   ・はじめて開いたとき、index.html と、そこから読み込むファイル
     （css・js・疾患データ・アイコン）をすべて端末に保存する
   ・ネットにつながっているときは、毎回サイトから最新を取ってきて保存し直す
   ・つながらないとき（3秒待っても返事がないときも）は、保存した分を使う
   ・保存するファイルの一覧は index.html から自動で読み取るので、
     疾患のファイルを足しても、ここを書き換える必要はない
   ================================================================ */

const CACHE = "pivot-map-v1";
const TIMEOUT_MS = 3000;

// index.html の <script src> と <link href> を拾って、保存するファイルの一覧を作る
async function filesFromIndex() {
  const res = await fetch("./index.html", { cache: "no-store" });
  const html = await res.text();
  const urls = new Set(["./", "./index.html", "./manifest.webmanifest",
    "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"]);
  for (const m of html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) {
    const u = m[1];
    if (/^https?:/.test(u) && !u.includes("fonts.googleapis.com")) continue; // 外部はフォントだけ
    urls.add(u.startsWith("http") ? u : "./" + u.replace(/^\.\//, ""));
  }
  return [...urls];
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const urls = await filesFromIndex();
    // 1つ失敗しても残りは保存する
    await Promise.all(urls.map(u => cache.add(new Request(u, { cache: "no-store" })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); // 古い保存分を消す
    await self.clients.claim();
  })());
});

// ネット優先。3秒で返事がなければ、保存した分を返す
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameSite = url.origin === self.location.origin;
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!sameSite && !font) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const fromNet = fetch(req).then(res => {
      if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
      return res;
    });
    const timeout = new Promise(resolve => setTimeout(resolve, TIMEOUT_MS, null));
    try {
      const res = await Promise.race([fromNet, timeout]);
      if (res) return res;
    } catch (e) { /* オフライン */ }
    const cached = await cache.match(req, { ignoreSearch: true })
      || (req.mode === "navigate" ? await cache.match("./index.html") : null);
    if (cached) return cached;
    return fromNet; // 保存もないときは、ネットの返事を待つ
  })());
});
