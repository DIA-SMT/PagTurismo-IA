/**
 * Clima actual de San Miguel de Tucumán, desde Open-Meteo.
 *
 * Open-Meteo es gratuito, no pide clave y no rastrea: el pedido sale del
 * servidor de Next, no del navegador de quien visita, y se cachea media hora.
 * Si la API no responde la landing se arma igual, sin el dato.
 */

/** Qué tiempo hace, como clave de los textos (lib/i18n/textos/comun.ts → clima). */
export type EstadoDelCielo = "despejado" | "algoNublado" | "nublado" | "niebla" | "tormenta" | "chaparrones" | "lluvia";

export type Clima = {
  temperatura: number;
  estado: EstadoDelCielo;
  icono: string;
};

// Plaza Independencia.
const URL_CLIMA =
  "https://api.open-meteo.com/v1/forecast?latitude=-26.8303&longitude=-65.2038" +
  "&current=temperature_2m,weather_code,is_day&timezone=America%2FArgentina%2FTucuman";

/** Códigos WMO agrupados en lo que alguien de visita necesita saber. */
function describir(codigo: number, esDeDia: boolean): Pick<Clima, "estado" | "icono"> {
  if (codigo === 0) return { estado: "despejado", icono: esDeDia ? "sol" : "luna" };
  if (codigo <= 2) return { estado: "algoNublado", icono: "nube-sol" };
  if (codigo === 3) return { estado: "nublado", icono: "nube" };
  if (codigo === 45 || codigo === 48) return { estado: "niebla", icono: "niebla" };
  if (codigo >= 95) return { estado: "tormenta", icono: "tormenta" };
  if (codigo >= 80) return { estado: "chaparrones", icono: "lluvia" };
  if (codigo >= 51) return { estado: "lluvia", icono: "lluvia" };
  return { estado: "nublado", icono: "nube" };
}

export async function getClima(): Promise<Clima | null> {
  try {
    const respuesta = await fetch(URL_CLIMA, {
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(4000),
    });
    if (!respuesta.ok) return null;
    const datos = await respuesta.json();
    const actual = datos?.current;
    if (typeof actual?.temperature_2m !== "number") return null;
    return {
      temperatura: Math.round(actual.temperature_2m),
      ...describir(actual.weather_code, actual.is_day === 1),
    };
  } catch {
    return null;
  }
}

/* ---- Pronóstico de los próximos días (para «Planificá tu visita») ---- */

/** El pronóstico de un día: cielo, mínima y máxima, y la probabilidad de lluvia (%). */
export type PronosticoDia = { estado: EstadoDelCielo; icono: string; min: number; max: number; lluvia: number };
/** Lo que cambia la visita: un día de lluvia (mejor bajo techo) o de calor fuerte (caminar temprano o al atardecer). */
export type AlertaClima = "lluvia" | "calor";

const URL_PRONOSTICO =
  "https://api.open-meteo.com/v1/forecast?latitude=-26.8303&longitude=-65.2038" +
  "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
  "&forecast_days=16&timezone=America%2FArgentina%2FTucuman";

/** La respuesta diaria de Open-Meteo, por fecha (AAAA-MM-DD). Lo que no cierra, se saltea. */
export function leerPronostico(datos: unknown): Map<string, PronosticoDia> {
  const d = (datos as { daily?: Record<string, unknown[]> } | null)?.daily;
  const dias = new Map<string, PronosticoDia>();
  if (!d || !Array.isArray(d.time)) return dias;
  d.time.forEach((fecha, i) => {
    const codigo = d.weather_code?.[i];
    const max = d.temperature_2m_max?.[i];
    const min = d.temperature_2m_min?.[i];
    if (typeof fecha !== "string" || typeof codigo !== "number" || typeof max !== "number" || typeof min !== "number") return;
    const lluvia = d.precipitation_probability_max?.[i];
    dias.set(fecha, { ...describir(codigo, true), min: Math.round(min), max: Math.round(max), lluvia: typeof lluvia === "number" ? Math.round(lluvia) : 0 });
  });
  return dias;
}

/** Lluvia si es probable (60 % o más, o 40 % con lluvia o tormenta anunciada); calor con 33 °C o más. */
export function alertaDelDia(p?: PronosticoDia): AlertaClima | null {
  if (!p) return null;
  if (p.lluvia >= 60 || (p.lluvia >= 40 && ["lluvia", "chaparrones", "tormenta"].includes(p.estado))) return "lluvia";
  if (p.max >= 33) return "calor";
  return null;
}

/** Los próximos 16 días. Se cachea tres horas; si Open-Meteo no responde, la visita se arma sin pronóstico. */
export async function getPronostico(): Promise<Map<string, PronosticoDia>> {
  try {
    const respuesta = await fetch(URL_PRONOSTICO, { next: { revalidate: 10_800 }, signal: AbortSignal.timeout(4000) });
    return respuesta.ok ? leerPronostico(await respuesta.json()) : new Map();
  } catch {
    return new Map();
  }
}
