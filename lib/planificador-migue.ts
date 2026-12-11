/**
 * «Planificá tu visita» desde el chat. Migue junta las respuestas en la charla; el chat las deja en la pestaña
 * (sessionStorage, no en la dirección) y lleva a /planifica, que arma la visita con su propio planificador.
 *
 * Sirve en el navegador: no importa lib/planificador.ts (que es del servidor). El servidor vuelve a validar todo
 * al armar la visita (leerPedido), así que acá alcanza con descartar lo que no tenga la forma esperada.
 */

/** Dónde deja el chat las respuestas para la página del planificador. */
export const RESPUESTAS_DE_MIGUE = "migue-planifica";
/** Aviso a la página cuando ya está abierta (el enlace a la misma página no la vuelve a montar). */
export const EVENTO_DE_MIGUE = "migue:planifica";

/** Los mismos topes que lib/planificador.ts (MAX_DIAS, MAX_GUSTOS). */
const MAX_DIAS = 7;
const MAX_GUSTOS = 500;

export type RespuestasPlan = {
  primeraVez: boolean | null;
  dias: number;
  llegada: string;
  compania: string;
  ritmo: string;
  intereses: string[];
  gustos: string;
  movilidadReducida: boolean;
};

export type OpcionesPlan = { temas: string[]; companias: readonly string[]; ritmos: readonly string[]; hoy: string };

const esDia = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));

/**
 * Las respuestas que mandó Migue, ya limpias, o null si no sirven. Lo que falta toma el valor del formulario:
 * ritmo normal, en pareja, desde hoy. Una llegada pasada pasa a hoy.
 */
export function respuestasDeMigue(valor: unknown, o: OpcionesPlan): RespuestasPlan | null {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const v = valor as Record<string, unknown>;
  const dias = Math.round(Number(v.dias));
  if (!Number.isFinite(dias) || dias < 1) return null;
  const validos = new Set([...o.temas, "agenda", "bus"]);
  const intereses = Array.isArray(v.intereses)
    ? [...new Set(v.intereses.filter((x): x is string => typeof x === "string" && validos.has(x)))]
    : [];
  const gustos = typeof v.gustos === "string" ? v.gustos.replace(/\s+/g, " ").trim().slice(0, MAX_GUSTOS) : "";
  return {
    primeraVez: v.primeraVez === true ? true : v.primeraVez === false ? false : null,
    dias: Math.min(dias, MAX_DIAS),
    llegada: esDia(v.llegada) && v.llegada >= o.hoy ? v.llegada : o.hoy,
    compania: o.companias.includes(String(v.compania)) ? String(v.compania) : "pareja",
    ritmo: o.ritmos.includes(String(v.ritmo)) ? String(v.ritmo) : "normal",
    intereses,
    gustos,
    movilidadReducida: v.movilidadReducida === true,
  };
}

/** Lee (y borra: se usa una sola vez) lo que dejó el chat en esta pestaña. */
export function tomarRespuestasDeMigue(o: OpcionesPlan): RespuestasPlan | null {
  try {
    const crudo = sessionStorage.getItem(RESPUESTAS_DE_MIGUE);
    if (!crudo) return null;
    sessionStorage.removeItem(RESPUESTAS_DE_MIGUE);
    return respuestasDeMigue(JSON.parse(crudo), o);
  } catch {
    return null;
  }
}

/** Lo usa el chat: deja las respuestas y, si la página ya está abierta, le avisa. */
export function dejarRespuestasParaElPlanificador(respuestas: unknown): void {
  try {
    sessionStorage.setItem(RESPUESTAS_DE_MIGUE, JSON.stringify(respuestas));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(EVENTO_DE_MIGUE));
}
