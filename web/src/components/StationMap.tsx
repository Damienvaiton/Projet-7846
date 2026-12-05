import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { Point, Station } from "../api";
import { formatEuros, formatKm } from "../format";

// IGN "Plan IGN" tiles, open access. The host is also listed in the CSP.
const TILES =
  "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0" +
  "&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM" +
  "&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";

// Elements are filled with textContent: external data is never parsed as HTML.
function element(tag: string, text: string) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function popup(station: Station) {
  const box = document.createElement("div");
  const estimate = station.distanceSource === "estimate" ? " (estimation)" : "";
  box.append(
    element("strong", `${station.address}, ${station.city}`),
    element("div", `Coût réel : ${formatEuros(station.totalCost)}`),
    element("div", `${formatKm(station.distanceKm)}${estimate}`),
  );
  return box;
}

interface Props {
  origin: Point;
  /** Sorted from the best to the worst. */
  stations: Station[];
  destination?: Point | null;
  /** Direct route, drawn when searching along a trip. */
  path?: [number, number][] | undefined;
}

export function StationMap({ origin, stations, destination, path }: Props) {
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

    L.circleMarker(start, { radius: 8, color: "#fff", fillColor: "#1746a2", fillOpacity: 1 })
      .bindTooltip("Départ")
      .addTo(layer);

    stations.forEach((station, index) => {
      const best = index === 0;
      L.marker([station.latitude, station.longitude], {
        icon: L.divIcon({
          className: best ? "station-pin best" : "station-pin",
          html: element("span", formatEuros(station.totalCost)),
          iconSize: [72, 30],
        }),
        title: `${best ? "La plus rentable : " : ""}${station.address}, ${station.city}`,
        zIndexOffset: best ? 1000 : 0,
      })
        .bindPopup(popup(station))
        .addTo(layer);
    });

    const points = stations.map((s): L.LatLngTuple => [s.latitude, s.longitude]);
    if (path) {
      L.polyline(path, { color: "#1746a2", weight: 5, opacity: 0.75 }).addTo(layer);
      points.push(...path);
    }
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
  }, [origin, stations, destination, path]);

  return <div ref={container} className="map" aria-label="Carte des stations" role="region" />;
}
