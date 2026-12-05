import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { Point } from "../api";
import type { Pin } from "../pins";

// IGN "Plan IGN" tiles, open access. The host is also listed in the CSP.
const TILES =
  "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0" +
  "&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM" +
  "&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";

/** Marker width and stacking order: what matters most stays on top. */
const looks = {
  empty: { width: 68, height: 26, order: 0 },
  station: { width: 72, height: 30, order: 100 },
  stop: { width: 34, height: 34, order: 900 },
  best: { width: 72, height: 30, order: 1000 },
} as const;

// Elements are filled with textContent: external data is never parsed as HTML.
function element(tag: string, text: string) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function popup(pin: Pin) {
  const box = document.createElement("div");
  box.append(element("strong", pin.title), ...pin.details.map((line) => element("div", line)));
  return box;
}

interface Props {
  origin: Point;
  pins: Pin[];
  destination?: Point | null;
  /** Direct route, drawn for a trip. */
  path?: [number, number][] | undefined;
}

export function StationMap({ origin, pins, destination, path }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);

  useEffect(() => {
    const created = L.map(container.current!);
    L.tileLayer(TILES, { attribution: "© IGN – Géoplateforme", maxZoom: 19 }).addTo(created);
    map.current = created;
    return () => {
      created.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const current = map.current!;
    const layer = L.layerGroup().addTo(current);
    const start: L.LatLngTuple = [origin.latitude, origin.longitude];

    if (path) L.polyline(path, { color: "#1746a2", weight: 5, opacity: 0.75 }).addTo(layer);

    L.circleMarker(start, { radius: 8, color: "#fff", fillColor: "#1746a2", fillOpacity: 1 })
      .bindTooltip("Départ")
      .addTo(layer);

    for (const pin of pins) {
      const { width, height, order } = looks[pin.kind];
      L.marker([pin.latitude, pin.longitude], {
        icon: L.divIcon({
          className: `station-pin ${pin.kind}`,
          html: element("span", pin.label),
          iconSize: [width, height],
        }),
        title: pin.title,
        zIndexOffset: order,
      })
        .bindPopup(popup(pin))
        .addTo(layer);
    }

    const points = pins.map((p): L.LatLngTuple => [p.latitude, p.longitude]);
    if (path) points.push(...path);
    if (destination) {
      L.circleMarker([destination.latitude, destination.longitude], {
        radius: 8,
        color: "#fff",
        fillColor: "#141a22",
        fillOpacity: 1,
      })
        .bindTooltip("Arrivée")
        .addTo(layer);
    }
    if (points.length) current.fitBounds([start, ...points], { padding: [40, 40], maxZoom: 15 });
    else current.setView(start, 13);

    return () => {
      layer.remove();
    };
  }, [origin, pins, destination, path]);

  return <div ref={container} className="map" aria-label="Carte des stations" role="region" />;
}
