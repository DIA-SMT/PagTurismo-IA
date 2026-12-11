import type { Parada } from "./recorrido-a-pie.ts";

/** Una marca del mapa: la parada en píxeles del dibujo. */
export type MarcaMapa = { x: number; y: number; numero: number; base: boolean; clase: "" | "inicio" | "fin" };
/** Una tesela del mapa de fondo: su número (z/x/y) y dónde va en el dibujo (en píxeles, ya escalada). */
export type Tesela = { z: number; x: number; y: number; izquierda: number; arriba: number; tamano: number };
/** El mapa de un día para la hoja impresa: teselas de fondo, el camino como `points` de una polilínea y las paradas. */
export type MapaHoja = { ancho: number; alto: number; teselas: Tesela[]; camino: string; marcas: MarcaMapa[]; recto: boolean };

const LADO = 256;
const ZOOM_MAX = 17;
const ZOOM_MIN = 11;
const redondo = (n: number) => Math.round(n * 10) / 10;

/** Web Mercator: lat/lng a píxeles del mundo en un zoom (como Leaflet y las teselas de OpenStreetMap). */
function aPixel(lat: number, lng: number, z: number) {
  const n = LADO * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

/**
 * El mapa de un día para la hoja impresa (donde no hay Leaflet): el mayor zoom en que entra todo el
 * recorrido con un margen, las teselas que cubren el recuadro (del zoom siguiente, dibujadas a la mitad,
 * para que en papel se lean nítidas) y el camino y las paradas en las mismas coordenadas.
 * Con el camino a pie, la línea lo sigue; sin él, une las paradas en orden (`recto`).
 * El alojamiento abre y cierra el día: va una sola marca, la de salida (como en el mapa de la página).
 */
export function mapaDelDia(paradas: Parada[], trazado: [number, number][] | undefined, ancho = 700, alto = 270, margen = 36): MapaHoja | null {
  if (!paradas.length) return null;
  const recto = !trazado || trazado.length < 2;
  const linea: [number, number][] = recto ? paradas.map((p) => [p.lat, p.lng]) : trazado;
  const todos = [...linea, ...paradas.map((p): [number, number] => [p.lat, p.lng])];
  const norte = Math.max(...todos.map((p) => p[0])), sur = Math.min(...todos.map((p) => p[0]));
  const este = Math.max(...todos.map((p) => p[1])), oeste = Math.min(...todos.map((p) => p[1]));

  let z = ZOOM_MAX;
  for (; z > ZOOM_MIN; z--) {
    const a = aPixel(norte, oeste, z), b = aPixel(sur, este, z);
    if (b.x - a.x <= ancho - 2 * margen && b.y - a.y <= alto - 2 * margen) break;
  }
  const a = aPixel(norte, oeste, z), b = aPixel(sur, este, z);
  // La esquina de arriba a la izquierda del recuadro, en píxeles del mundo (el recorrido, centrado).
  const x0 = (a.x + b.x) / 2 - ancho / 2, y0 = (a.y + b.y) / 2 - alto / 2;
  const plano = (lat: number, lng: number) => { const p = aPixel(lat, lng, z); return { x: redondo(p.x - x0), y: redondo(p.y - y0) }; };

  // Teselas del zoom siguiente: cada una ocupa medio lado en el dibujo.
  const zt = z + 1, tamano = LADO / 2;
  const teselas: Tesela[] = [];
  const total = 2 ** zt;
  for (let ty = Math.floor((y0 * 2) / LADO); ty * tamano < y0 + alto; ty++) {
    for (let tx = Math.floor((x0 * 2) / LADO); tx * tamano < x0 + ancho; tx++) {
      if (ty < 0 || ty >= total) continue;
      teselas.push({ z: zt, x: ((tx % total) + total) % total, y: ty, izquierda: redondo(tx * tamano - x0), arriba: redondo(ty * tamano - y0), tamano });
    }
  }

  const cuantas = paradas.filter((p) => !p.base).length;
  const marcas: MarcaMapa[] = [];
  paradas.forEach((p, i) => {
    if (p.base && i > 0) return;
    const clase = p.base || cuantas < 2 ? "" : p.numero === 1 ? "inicio" : p.numero === cuantas ? "fin" : "";
    marcas.push({ ...plano(p.lat, p.lng), numero: p.numero, base: !!p.base, clase });
  });
  // El alojamiento abajo de todo y las paradas de la última a la primera: si se tocan, se leen los números (la 1 arriba).
  marcas.sort((m, n) => (n.base ? 1 : 0) - (m.base ? 1 : 0) || n.numero - m.numero);
  const camino = linea.length > 1 ? linea.map(([lat, lng]) => { const q = plano(lat, lng); return `${q.x},${q.y}`; }).join(" ") : "";
  return { ancho, alto, teselas, camino, marcas, recto };
}

/** Las direcciones de las teselas: OpenStreetMap o, si no carga, CARTO (el mismo respaldo que los mapas del sitio). */
export const URL_TESELA = {
  osm: (t: Tesela) => `https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`,
  carto: (t: Tesela) => `https://${"abcd"[(t.x + t.y) % 4]}.basemaps.cartocdn.com/rastertiles/voyager/${t.z}/${t.x}/${t.y}.png`,
};
export type Teselas = keyof typeof URL_TESELA;

/** «10–12 de diciembre», «30 de diciembre – 2 de enero» o un solo día: las fechas de la visita, en el idioma. */
export function rangoDeFechas(desde: string, hasta: string, intl: string): string {
  const f = new Intl.DateTimeFormat(intl, { day: "numeric", month: "long", timeZone: "UTC" });
  const a = new Date(`${desde}T12:00:00Z`), b = new Date(`${hasta}T12:00:00Z`);
  return (desde === hasta ? f.format(a) : f.formatRange(a, b)).replace(/[   ]/g, " ");
}
