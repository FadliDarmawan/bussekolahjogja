/**
 * Router berbasis hash (jalan di hosting statis tanpa konfigurasi).
 *   #/                                  semua layanan
 *   #/gunungkidul                       satu kabupaten
 *   #/gunungkidul/sibona-semanu         satu rute
 *   #/gunungkidul/sibona-semanu/dari-wonosari   satu rute, arah tertentu
 */
export function createRouter({ services, routes }) {
  const slugs = new Set(services.map((s) => s.slug));
  const routeById = new Map(routes.map((r) => [r.id, r]));

  function parse(hash = location.hash) {
    const [a, b, c] = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    let slug = slugs.has(a) ? a : "";
    const route = routeById.get(b);
    if (!route) return { slug, routeId: "", dirId: "" };
    slug = route.service; // rute selalu milik layanannya
    const dir = route.directions.find((d) => d.id === c) ?? route.directions[0];
    return { slug, routeId: route.id, dirId: dir.id };
  }

  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn(parse()));
  window.addEventListener("hashchange", emit);

  return {
    get: parse,
    subscribe(fn) {
      listeners.add(fn);
      fn(parse());
    },
  };
}
