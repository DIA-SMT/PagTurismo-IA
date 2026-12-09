"use client";

import "leaflet/dist/leaflet.css";

import type { LayerGroup, Map as MapaLeaflet } from "leaflet";
import { useEffect, useRef, useState } from "react";

import type { Parada } from "@/lib/recorrido-a-pie";

type Leaflet = typeof import("leaflet");

/**
 * El mapa de un día de «Planificá tu visita»: las paradas numeradas como en la lista y el camino a pie por las calles
 * entre ellas (con un andar animado que marca el sentido). Mientras llega el camino, o si no se pudo calcular, las
 * paradas se unen con líneas rectas punteadas. Es un complemento: la lista del día ya dice todo (por eso el mapa no
 * recibe el foco). Leaflet se carga recién cuando se abre el mapa.
 */
export function MapaDelDia({ paradas, trazado, etiqueta }: { paradas: Parada[]; trazado?: [number, number][]; etiqueta: string }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<{ L: Leaflet; m: MapaLeaflet } | null>(null);
  const [listo, setListo] = useState(0);

  // El mapa y las paradas.
  useEffect(() => {
    let vivo = true;
    let quitar: (() => void) | undefined;
    import("leaflet").then(({ default: L }) => {
      if (!vivo || !contenedor.current || !paradas.length) return;
      const m = L.map(contenedor.current, { zoomControl: true, scrollWheelZoom: false, keyboard: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(m);
      for (const p of paradas) {
        // El número va como texto del ícono; los nombres, en el globo (como texto, nunca HTML de los datos).
        const nombre = `${p.numero}. ${p.titulos.join(" · ")}`;
        const clase = `mapa-dia__marca${p.numero === 1 ? " mapa-dia__marca--inicio" : ""}${p.numero === paradas.length && paradas.length > 1 ? " mapa-dia__marca--fin" : ""}`;
        const icono = L.divIcon({ className: clase, html: String(p.numero), iconSize: [30, 30], iconAnchor: [15, 15] });
        L.marker([p.lat, p.lng], { icon: icono, keyboard: false, title: nombre, zIndexOffset: 1000 - p.numero })
          .bindTooltip(nombre, { direction: "top", offset: [0, -16] })
          .addTo(m);
      }
      encuadrar(L, m, paradas.map((p) => [p.lat, p.lng]));
      // Si el contenedor cambia de tamaño (se abrió, se giró el celular), Leaflet tiene que volver a medir.
      const medir = new ResizeObserver(() => m.invalidateSize());
      medir.observe(contenedor.current);
      mapa.current = { L, m };
      setListo((n) => n + 1);
      quitar = () => {
        medir.disconnect();
        mapa.current = null;
        m.remove();
      };
    });
    return () => {
      vivo = false;
      quitar?.();
    };
  }, [paradas]);

  // El camino: por las calles si ya llegó; si no, rectas punteadas entre las paradas.
  useEffect(() => {
    if (!mapa.current || paradas.length < 2) return;
    const { L, m } = mapa.current;
    const capa: LayerGroup = L.layerGroup().addTo(m);
    if (trazado && trazado.length > 1) {
      L.polyline(trazado, { color: "#fff", weight: 9, opacity: 0.9, interactive: false }).addTo(capa);
      L.polyline(trazado, { color: "#0066FF", weight: 5, opacity: 0.95, interactive: false }).addTo(capa);
      L.polyline(trazado, { color: "#fff", weight: 3, opacity: 0.95, dashArray: "1 14", lineCap: "round", className: "mapa-dia__andar", interactive: false }).addTo(capa);
      encuadrar(L, m, trazado);
    } else {
      L.polyline(paradas.map((p) => [p.lat, p.lng]), { color: "#0066FF", weight: 3, opacity: 0.7, dashArray: "6 8", interactive: false }).addTo(capa);
    }
    return () => {
      capa.remove();
    };
  }, [listo, trazado, paradas]);

  return <div ref={contenedor} className="mapa-dia" role="region" aria-label={etiqueta} />;
}

function encuadrar(L: Leaflet, m: MapaLeaflet, puntos: [number, number][]) {
  if (puntos.length === 1) m.setView(puntos[0], 16);
  else m.fitBounds(L.latLngBounds(puntos), { padding: [36, 36], maxZoom: 17 });
}

/** «Cómo llegar a pie» en Google Maps, pasando por las paradas en orden (hasta 10). */
export function enlaceComoLlegar(paradas: { lat: number; lng: number }[]): string | null {
  if (paradas.length < 2) return null;
  const p = paradas.slice(0, 10).map((x) => `${x.lat},${x.lng}`);
  const u = new URL("https://www.google.com/maps/dir/");
  u.searchParams.set("api", "1");
  u.searchParams.set("origin", p[0]);
  u.searchParams.set("destination", p.at(-1)!);
  if (p.length > 2) u.searchParams.set("waypoints", p.slice(1, -1).join("|"));
  u.searchParams.set("travelmode", "walking");
  return u.href;
}
