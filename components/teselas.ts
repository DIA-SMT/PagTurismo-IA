import type * as Leaflet from "leaflet";

const OSM = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATRIBUCION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
/** De respaldo: los mismos datos de OpenStreetMap servidos por CARTO, por si el servidor de OSM no responde. */
const RESPALDO = "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
const RESPALDO_ATRIBUCION = `${OSM_ATRIBUCION} &copy; <a href="https://carto.com/attributions">CARTO</a>`;
/** Cuántas teselas tienen que fallar, sin que cargue ninguna, para pasar al respaldo. */
const FALLAS = 3;

/**
 * El fondo de los mapas del sitio. Si las teselas de OpenStreetMap no llegan (el servidor no responde o la red
 * de quien mira lo bloquea), el mapa pasa solo al respaldo en vez de quedar gris.
 */
export function agregarTeselas(L: typeof Leaflet, mapa: Leaflet.Map): void {
  const osm = L.tileLayer(OSM, { maxZoom: 19, attribution: OSM_ATRIBUCION }).addTo(mapa);
  let cargadas = 0;
  let fallas = 0;
  osm.on("tileload", () => { cargadas++; });
  osm.on("tileerror", () => {
    if (cargadas > 0 || ++fallas !== FALLAS) return;
    mapa.removeLayer(osm);
    L.tileLayer(RESPALDO, { maxZoom: 19, subdomains: "abcd", attribution: RESPALDO_ATRIBUCION }).addTo(mapa);
  });
}
