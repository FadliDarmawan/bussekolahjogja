import { CONFIG } from "./config.js";

const ATTRIBUTION =
  '<a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a> © <a href="https://openstreetmap.org" target="_blank" rel="noopener">OpenStreetMap</a>';

/* Ketebalan garis per state × zoom. state: normal | selected | dim */
const byState = (normal, selected, dim) => ["case", ["==", ["get", "state"], "selected"], selected, ["==", ["get", "state"], "dim"], dim, normal];
const widthExpr = (n, s, d) => ["interpolate", ["linear"], ["zoom"], 8, byState(n * 0.6, s * 0.6, d * 0.6), 14, byState(n * 1.4, s * 1.4, d * 1.4)];

function buildStyle() {
  // Gaya terhosting Protomaps (sama seperti proyek Semarang): sprite, glyph, dan tile sudah termasuk.
  if (CONFIG.protomapsApiKey) {
    return `https://api.protomaps.com/styles/v5/${CONFIG.theme}/${CONFIG.lang}.json?key=${CONFIG.protomapsApiKey}`;
  }
  const style = { version: 8, glyphs: CONFIG.glyphs, sprite: CONFIG.sprite, sources: {}, layers: [] };
  const { protomapsApiKey: key, pmtilesUrl: pmtiles } = CONFIG;

  if (key || pmtiles) {
    style.sources.protomaps = key
      ? { type: "vector", tiles: [`https://api.protomaps.com/tiles/v4/{z}/{x}/{y}.mvt?key=${key}`], maxzoom: 15, attribution: ATTRIBUTION }
      : { type: "vector", url: `pmtiles://${new URL(pmtiles, location.href).href}`, attribution: ATTRIBUTION };
    const base = window.protomaps_themes_base;
    style.layers = base.layers("protomaps", base.namedTheme(CONFIG.theme), { lang: CONFIG.lang });
  } else {
    console.warn("[peta] protomapsApiKey / pmtilesUrl belum diisi di js/config.js, memakai tile OSM sementara.");
    style.sources.osm = {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© OpenStreetMap contributors",
    };
    style.layers = [{ id: "osm", type: "raster", source: "osm" }];
  }
  return style;
}

/** Panah arah putih untuk garis rute terpilih. */
function chevronImage() {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  g.strokeStyle = "#fff";
  g.lineWidth = 5;
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  g.moveTo(11, 8);
  g.lineTo(21, 16);
  g.lineTo(11, 24);
  g.stroke();
  return g.getImageData(0, 0, size, size);
}

export function createMap({ container, onRouteClick }) {
  if (CONFIG.pmtilesUrl && !CONFIG.protomapsApiKey) {
    maplibregl.addProtocol("pmtiles", new pmtiles.Protocol().tile);
  }

  const map = new maplibregl.Map({
    container,
    style: buildStyle(),
    center: CONFIG.home.center,
    zoom: CONFIG.home.zoom,
    attributionControl: { compact: true },
    pitchWithRotate: false,
    dragRotate: false,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(
    new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }),
    "top-right"
  );

  let loaded = false;
  let pending = null;

  map.on("load", () => {
    map.addImage("chev", chevronImage(), { pixelRatio: 2 });
    loaded = true;
    if (pending) apply(pending);
    pending = null;
  });

  /** Source dibuat langsung berisi data (bukan kosong lalu setData): lebih andal di MapLibre 4.x. */
  function addLayers(routesFC, stopsFC) {
    map.addSource("routes", { type: "geojson", data: routesFC });
    map.addSource("stops", { type: "geojson", data: stopsFC });
    // Label halte memakai source sendiri: layer simbol menunggu glyph font, dan itu tidak boleh menahan lingkaran halte.
    map.addSource("stop-labels", { type: "geojson", data: stopsFC });

    // Rute diletakkan di bawah label basemap agar nama jalan/tempat tetap terbaca.
    const firstLabel = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    const line = { "line-cap": "round", "line-join": "round" };

    map.addLayer({ id: "routes-casing", type: "line", source: "routes", layout: line,
      paint: { "line-color": "#ffffff", "line-width": widthExpr(7, 10, 5), "line-opacity": byState(1, 1, 0.5) } }, firstLabel);
    map.addLayer({ id: "routes-line", type: "line", source: "routes", layout: line, filter: ["!=", ["get", "closed"], true],
      paint: { "line-color": ["case", ["==", ["get", "state"], "dim"], "#a9a79c", ["get", "color"]], "line-width": widthExpr(4, 6, 3), "line-opacity": byState(0.95, 1, 0.7) } }, firstLabel);
    // Rute libur: abu-abu putus-putus.
    map.addLayer({ id: "routes-closed", type: "line", source: "routes", filter: ["==", ["get", "closed"], true],
      layout: { "line-cap": "butt", "line-join": "round" },
      paint: { "line-color": "#8a8f98", "line-width": widthExpr(4, 6, 3), "line-dasharray": [1.4, 1.6], "line-opacity": 0.9 } }, firstLabel);
    map.addLayer({ id: "routes-hit", type: "line", source: "routes", layout: line,
      paint: { "line-color": "rgba(0,0,0,0.001)", "line-width": 22 } });

    map.addLayer({ id: "routes-arrows", type: "symbol", source: "routes", filter: ["==", ["get", "state"], "selected"],
      layout: { "symbol-placement": "line", "symbol-spacing": 64, "icon-image": "chev", "icon-size": 0.7,
                "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true } });

    map.addLayer({ id: "stops-circle", type: "circle", source: "stops",
      paint: { "circle-radius": byState(4.5, 7, 3.5), "circle-color": "#ffffff", "circle-stroke-width": 3, "circle-stroke-color": ["case", ["any", ["==", ["get", "state"], "dim"], ["==", ["get", "closed"], true]], "#a9a79c", ["get", "color"]],
               "circle-opacity": byState(1, 1, 0.6), "circle-stroke-opacity": byState(1, 1, 0.6) } });
    map.addLayer({ id: "stops-label", type: "symbol", source: "stop-labels", filter: ["==", ["get", "state"], "selected"],
      layout: { "text-field": ["get", "name"], "text-font": CONFIG.labelFont, "text-size": 12, "text-anchor": "top",
                "text-offset": [0, 0.9], "text-max-width": 9, "text-optional": true },
      paint: { "text-color": "#171a21", "text-halo-color": "#ffffff", "text-halo-width": 1.6 } });

    map.on("click", "routes-hit", (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (id) onRouteClick(id);
    });
    map.on("mouseenter", "routes-hit", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "routes-hit", () => (map.getCanvas().style.cursor = ""));
  }

  function apply({ routes, selectedId, dirId, fit, padding, service }) {
    const lineFeatures = [];
    const stopFeatures = [];
    const coords = [];

    for (const r of routes) {
      const isSel = r.id === selectedId;
      const state = selectedId ? (isSel ? "selected" : "dim") : "normal";
      const dir = (isSel && r.directions.find((d) => d.id === dirId)) || r.directions[0];
      const props = { id: r.id, color: r.color, state, closed: !!r.closed };

      // Rute terpilih: hanya arah yang dipilih. Lainnya: semua arah (berangkat & pulang).
      for (const d of isSel ? [dir] : r.directions) {
        lineFeatures.push({ type: "Feature", properties: props, geometry: { type: "LineString", coordinates: d.geometry } });
        if (!selectedId || isSel) coords.push(...d.geometry);
      }

      // Rute terpilih: halte arah yang dipilih. Lainnya: hanya ujung-ujungnya.
      const stops = isSel ? (dir.stopNames ? r.stops.filter((x) => dir.stopNames.includes(x.name)) : r.stops) : [r.stops[0], r.stops[r.stops.length - 1]];
      for (const s of stops) {
        stopFeatures.push({ type: "Feature", properties: { ...props, name: s.name }, geometry: { type: "Point", coordinates: [s.lng, s.lat] } });
      }
    }

    // Rute terpilih digambar paling atas.
    lineFeatures.sort((a, b) => (a.properties.state === "selected") - (b.properties.state === "selected"));

    const routesFC = { type: "FeatureCollection", features: lineFeatures };
    const stopsFC = { type: "FeatureCollection", features: stopFeatures };
    if (map.getSource("routes")) {
      map.getSource("routes").setData(routesFC);
      map.getSource("stops").setData(stopsFC);
      map.getSource("stop-labels").setData(stopsFC);
    } else {
      addLayers(routesFC, stopsFC);
    }

    if (!fit) return;
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 700;
    if (coords.length) {
      const bounds = coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
      map.fitBounds(bounds, { padding, maxZoom: CONFIG.maxFitZoom, duration });
    } else {
      const target = service ?? CONFIG.home;
      map.flyTo({ center: target.center, zoom: target.zoom, duration });
    }
  }

  return {
    /** Gambar rute dan (opsional) pindahkan kamera. Aman dipanggil sebelum peta selesai dimuat. */
    show(args) {
      loaded ? apply(args) : (pending = args);
    },
    resize: () => map.resize(),
    map,
  };
}
