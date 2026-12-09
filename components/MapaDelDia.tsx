"use client";

import "leaflet/dist/leaflet.css";

import { useEffect, useRef } from "react";

export type PuntoDelDia = { lat: number; lng: number; titulo: string };

/**
 * El mapa de un día de «Planificá tu visita»: las actividades con ubicación, numeradas en el orden del día y unidas
 * por una línea. Es un complemento: la lista del día ya dice todo (por eso el mapa no recibe el foco). Leaflet se
 * carga recién cuando se abre el mapa.
 */
export function MapaDelDia({ puntos, etiqueta }: { puntos: PuntoDelDia[]; etiqueta: string }) {
  const contenedor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    let quitar: (() => void) | undefined;
    import("leaflet").then(({ default: L }) => {
      if (!vivo || !contenedor.current || !puntos.length) return;
      const m = L.map(contenedor.current, { zoomControl: true, scrollWheelZoom: false, keyboard: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(m);
      const coords = puntos.map((p) => [p.lat, p.lng] as [number, number]);
      if (coords.length > 1) L.polyline(coords, { color: "#0066FF", weight: 3, opacity: 0.7, dashArray: "6 8" }).addTo(m);
      puntos.forEach((p, i) => {
        // El número va como texto del ícono; el nombre, en el globo (como texto, nunca HTML de los datos).
        const icono = L.divIcon({ className: "mapa-dia__marca", html: String(i + 1), iconSize: [28, 28], iconAnchor: [14, 14] });
        L.marker([p.lat, p.lng], { icon: icono, keyboard: false, title: `${i + 1}. ${p.titulo}` }).bindTooltip(`${i + 1}. ${p.titulo}`, { direction: "top", offset: [0, -14] }).addTo(m);
      });
      if (coords.length === 1) m.setView(coords[0], 16);
      else m.fitBounds(L.latLngBounds(coords), { padding: [32, 32], maxZoom: 17 });
      quitar = () => m.remove();
    });
    return () => {
      vivo = false;
      quitar?.();
    };
  }, [puntos]);

  return <div ref={contenedor} className="mapa-dia" role="region" aria-label={etiqueta} />;
}

/** «Cómo llegar a pie» en Google Maps, pasando por las actividades en orden (hasta 10 puntos). */
export function enlaceComoLlegar(puntos: PuntoDelDia[]): string | null {
  if (puntos.length < 2) return null;
  const p = puntos.slice(0, 10).map((x) => `${x.lat},${x.lng}`);
  const u = new URL("https://www.google.com/maps/dir/");
  u.searchParams.set("api", "1");
  u.searchParams.set("origin", p[0]);
  u.searchParams.set("destination", p.at(-1)!);
  if (p.length > 2) u.searchParams.set("waypoints", p.slice(1, -1).join("|"));
  u.searchParams.set("travelmode", "walking");
  return u.href;
}
