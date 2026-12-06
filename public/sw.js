// Bellmont City's service worker: makes the site installable as an app (Android browsers want one with a fetch
// handler). The website never gets stale code: its pages come from the network, and only when offline does a page
// load fall back to the game's files kept on the device (browsers download them quietly too), else the last start page.
// The apps (Android, Windows) run the game from files kept on the device instead (the "pack", src/lib/pack.ts): its
// pages live under /pack/<id>/ and are answered from PACK_CACHE, where the app's download screen put them; so are the
// site's own pictures (/avatars/…, /flags/…) those pages ask for, from their pack's copy. Fonts are kept too.
const PAGE_CACHE = "bellmont-page-v1", PACK_CACHE = "bellmont-pack", FONT_CACHE = "bellmont-fonts";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== PAGE_CACHE && key !== PACK_CACHE && key !== FONT_CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
const packOf = (path) => { const m = /^\/pack\/([0-9a-f]{6,40})\//.exec(path); return m ? m[1] : null; };
async function fromPack(key, request) {
  const cache = await caches.open(PACK_CACHE), hit = await cache.match(key);
  if (hit) return hit;
  return fetch(request);
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE), hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok || response.type === "opaque") await cache.put(request, response.clone()).catch(() => {});
      return response;
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (packOf(url.pathname)) { event.respondWith(fromPack(url.pathname, request)); return; }
  if (request.mode !== "navigate") {
    // (A pack's page asking for one of the site's files by its absolute path: its pack's copy.)
    if (!event.clientId || url.pathname === "/pack.json" || url.pathname === "/version.json" || url.pathname === "/sw.js") return;
    event.respondWith((async () => {
      const client = await self.clients.get(event.clientId), id = client ? packOf(new URL(client.url).pathname) : null;
      return id ? fromPack(`/pack/${id}${url.pathname}`, request) : fetch(request);
    })());
    return;
  }
  event.respondWith((async () => {
    // An app opening the game (/?app=…) with its files kept: straight to them, no trip to the internet.
    const app = url.searchParams.get("app");
    if (url.pathname === "/" && (app === "windows" || app === "android") && url.searchParams.get("nopack") !== "1" && url.searchParams.get("bg") !== "1") {
      try {
        const cache = await caches.open(PACK_CACHE), mark = await cache.match("/pack-installed"), id = mark ? (await mark.text()).trim() : "";
        if (/^[0-9a-f]{6,40}$/.test(id) && await cache.match(`/pack/${id}/index.html`)) return Response.redirect(`/pack/${id}/index.html${url.search}${url.hash}`, 302);
      } catch { /* the website, as usual */ }
    }
    try {
      const response = await fetch(request);
      if (response.ok) { const cache = await caches.open(PAGE_CACHE); await cache.put("/", response.clone()); }
      return response;
    } catch {
      // Offline: the game's files kept on this device (a browser keeps them too), else the last start page.
      if (url.pathname === "/" || url.pathname === "/index.html") {
        try {
          const cache = await caches.open(PACK_CACHE), mark = await cache.match("/pack-installed"), id = mark ? (await mark.text()).trim() : "";
          if (/^[0-9a-f]{6,40}$/.test(id) && await cache.match(`/pack/${id}/index.html`)) return Response.redirect(`/pack/${id}/index.html${url.search}${url.hash}`, 302);
        } catch { /* */ }
      }
      return (await caches.match("/")) ?? new Response("Bellmont City needs an internet connection.", { status: 503, headers: { "Content-Type": "text/plain" } });
    }
  })());
});

// Notifications: the game's skyline as the small icon; a big picture only when another player is involved — theirs,
// made round (or their initial in a circle). Tapping one brings the game forward (an invitation opens its room).
async function roundIcon(url, who) {
  const S = 192;
  try {
    const c = new OffscreenCanvas(S, S), g = c.getContext("2d");
    g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.closePath(); g.clip();
    if (url) {
      const res = await fetch(url, { mode: "cors", referrerPolicy: "no-referrer" });
      const img = await createImageBitmap(await res.blob());
      const k = Math.max(S / img.width, S / img.height);
      g.drawImage(img, (S - img.width * k) / 2, (S - img.height * k) / 2, img.width * k, img.height * k);
    } else {
      const name = String(who || "?"), hue = [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
      g.fillStyle = `hsl(${hue} 55% 42%)`; g.fillRect(0, 0, S, S);
      g.fillStyle = "#fff"; g.font = "800 92px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText((name[0] || "?").toUpperCase(), S / 2, S / 2 + 4);
    }
    const blob = await c.convertToBlob({ type: "image/png" });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:image/png;base64,${btoa(bin)}`;
  } catch { return url || undefined; }
}
self.addEventListener("push", (event) => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { data: { body: event.data && event.data.text() } }; }
  const d = msg.data || {}, n = msg.notification || {};
  const title = d.title || n.title || "Bellmont City";
  event.waitUntil((async () => {
    const icon = d.icon || d.who ? await roundIcon(d.icon, d.who) : undefined;
    await self.registration.showNotification(title, {
      body: d.body || n.body || "",
      ...(icon ? { icon } : {}),
      badge: "/badge-96.png",
      tag: d.tag || undefined,
      data: { link: d.link || "/" },
    });
  })());
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/";
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) { if ("focus" in w) { await w.focus(); if (link !== "/" && "navigate" in w) await w.navigate(link).catch(() => {}); return; } }
    await self.clients.openWindow(link);
  })());
});
