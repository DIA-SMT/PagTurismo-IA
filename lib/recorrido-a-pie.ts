/**
 * El recorrido a pie de un día de «Planificá tu visita»: las paradas (las actividades con ubicación, en orden) y el
 * camino por las calles entre ellas, que el servidor pide a OSRM sobre OpenStreetMap (/api/planifica/recorrido).
 * Lo usan el servidor y el navegador: acá no hay nada de servidor.
 */
import { distanciaMetros } from "./turismo/alojamientos.ts";

export type Punto = { lat: number; lng: number };
export type Tramo = { metros: number; minutos: number };
/** El camino por las calles ([lat, lng] en orden) y cuánto se camina entre una parada y la siguiente. */
export type RecorridoAPie = { trazado: [number, number][]; tramos: Tramo[] };
/** Un punto del mapa del día: una o más actividades seguidas en el mismo lugar, o el alojamiento (`base`, número 0). */
export type Parada = Punto & { numero: number; titulos: string[]; actividades: number[]; base?: boolean };
/** Dónde se aloja la persona (lo elige en la visita): cada día arranca y termina ahí. */
export type Base = Punto & { id: string; nombre: string };

/** San Miguel de Tucumán y alrededores (Yerba Buena, Tafí Viejo, Banda del Río Salí): más allá no se camina. */
const CAJA = { latMin: -27.0, latMax: -26.6, lngMin: -65.45, lngMax: -65.05 };
export const MAX_PARADAS = 10;
/** Más que esto entre dos paradas ya no es para caminar: se sugiere taxi, colectivo o bici. */
export const LEJOS_METROS = 2500;
/** Dos actividades seguidas a menos de esto son la misma parada (un museo dentro de un parque, la misma plaza). */
const MISMO_LUGAR_METROS = 40;

export const enTucuman = (p: Punto) =>
  Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= CAJA.latMin && p.lat <= CAJA.latMax && p.lng >= CAJA.lngMin && p.lng <= CAJA.lngMax;

/**
 * Las paradas del día en orden, numeradas desde 1. Las actividades sin ubicación (o fuera de la ciudad) no cuentan.
 * Con alojamiento elegido, el día arranca y termina ahí (si hay al menos una actividad en el mapa).
 */
export function paradasDelDia(actividades: { titulo: string; coordenadas?: Punto }[], base?: Base | null): Parada[] {
  const conBase = base && enTucuman(base) ? base : undefined;
  const maximo = conBase ? MAX_PARADAS - 2 : MAX_PARADAS;
  const paradas: Parada[] = [];
  actividades.forEach((a, j) => {
    if (!a.coordenadas || !enTucuman(a.coordenadas)) return;
    const ultima = paradas.at(-1);
    if (ultima && distanciaMetros(ultima, a.coordenadas) < MISMO_LUGAR_METROS) {
      ultima.titulos.push(a.titulo);
      ultima.actividades.push(j);
      return;
    }
    if (paradas.length >= maximo) return;
    paradas.push({ lat: a.coordenadas.lat, lng: a.coordenadas.lng, numero: paradas.length + 1, titulos: [a.titulo], actividades: [j] });
  });
  if (!conBase || !paradas.length) return paradas;
  const casa = (): Parada => ({ lat: conBase.lat, lng: conBase.lng, numero: 0, titulos: [conBase.nombre], actividades: [], base: true });
  return [casa(), ...paradas, casa()];
}

/** Las paradas como texto para la dirección del pedido («lat,lng;lat,lng»): también es la clave de la caché. */
export const textoDePuntos = (puntos: Punto[]) => puntos.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(";");

/** Lee «lat,lng;lat,lng…»: entre 2 y MAX_PARADAS puntos, todos en la ciudad. Si algo no cierra, null. */
export function leerPuntos(texto: string | null | undefined): Punto[] | null {
  if (!texto || texto.length > 400) return null;
  const partes = texto.split(";");
  if (partes.length < 2 || partes.length > MAX_PARADAS) return null;
  const puntos: Punto[] = [];
  for (const parte of partes) {
    const m = /^(-?\d{1,3}(?:\.\d{1,7})?),(-?\d{1,3}(?:\.\d{1,7})?)$/.exec(parte.trim());
    if (!m) return null;
    const p = { lat: Number(m[1]), lng: Number(m[2]) };
    if (!enTucuman(p)) return null;
    puntos.push(p);
  }
  return puntos;
}

/** El pedido a OSRM (perfil a pie): ojo, OSRM va «lng,lat». */
export function urlOsrm(base: string, puntos: Punto[]): string {
  const u = new URL(`${base.replace(/\/$/, "")}/${puntos.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(";")}`);
  u.searchParams.set("overview", "full");
  u.searchParams.set("geometries", "geojson");
  u.searchParams.set("steps", "false");
  return u.href;
}

const redondo = (n: number, decimales: number) => Math.round(n * 10 ** decimales) / 10 ** decimales;

/** La respuesta de OSRM, recortada a lo que usa el mapa. Si no es una ruta válida (o no une las paradas), null. */
export function leerOsrm(json: unknown, paradas: number): RecorridoAPie | null {
  const ruta = (json as { code?: string; routes?: unknown[] } | null)?.code === "Ok" ? (json as { routes: unknown[] }).routes?.[0] : undefined;
  const r = ruta as { geometry?: { coordinates?: unknown }; legs?: { distance?: unknown; duration?: unknown }[] } | undefined;
  const coordenadas = r?.geometry?.coordinates;
  if (!Array.isArray(coordenadas) || coordenadas.length < 2 || !Array.isArray(r?.legs) || r.legs.length !== paradas - 1) return null;
  const trazado: [number, number][] = [];
  for (const c of coordenadas) {
    if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number") return null;
    trazado.push([redondo(c[1], 5), redondo(c[0], 5)]);
  }
  const tramos = r.legs.map((t) => ({
    metros: Math.round(Number(t.distance) || 0),
    // OSRM a pie calcula a unos 5 km/h; se redondea hacia arriba y nunca es 0.
    minutos: Math.max(1, Math.ceil((Number(t.duration) || 0) / 60)),
  }));
  return { trazado, tramos };
}

/** «350 m», «1,2 km» (con la coma o el punto del idioma). */
export function distanciaTexto(metros: number, intl: string): string {
  if (metros < 1000) return `${Math.max(50, Math.round(metros / 50) * 50)} m`;
  return `${(metros / 1000).toLocaleString(intl, { maximumFractionDigits: 1 })} km`;
}

/** «12 min», «1 h 05 min». */
export function duracionTexto(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  return `${Math.floor(minutos / 60)} h ${String(minutos % 60).padStart(2, "0")} min`;
}
