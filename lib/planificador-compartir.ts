/**
 * Visitas compartidas del planificador (/planifica?visita=…): lo que llega para guardar se vuelve a leer campo por
 * campo, con largos acotados, y solo con enlaces dentro del sitio. Nada de la persona: ni lo que escribió en el
 * formulario ni desde dónde la armó; solo la visita tal como la ve.
 */
import type { EstadoDelCielo, PronosticoDia } from "./clima";
import type { ActividadPlan, DiaPlan, Momento, Plan, TipoItem } from "./planificador";
import { enTucuman, type Base } from "./recorrido-a-pie.ts";
import type { SugerenciaAlojamiento, TipoAlojamiento } from "./turismo/alojamientos";

/** El código de una visita compartida: 12 letras, números, «-» o «_». */
export const ID_VISITA = /^[A-Za-z0-9_-]{12}$/;
/** Hasta cuándo se puede abrir una visita compartida: 30 días después de su último día. */
export const DIAS_DESPUES = 30;

const MOMENTOS: Momento[] = ["manana", "mediodia", "tarde", "noche"];
const TIPOS: TipoItem[] = ["lugar", "experiencia", "recorrido", "sabor", "escapada", "evento", "bus"];
const CIELOS: EstadoDelCielo[] = ["despejado", "algoNublado", "nublado", "niebla", "tormenta", "chaparrones", "lluvia"];
const ICONOS_CIELO = ["sol", "luna", "nube-sol", "nube", "niebla", "tormenta", "lluvia"];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]?\d|2[0-3]):[0-5]\d$/;
/** Solo direcciones de este sitio: «/lugares/x», «/bus-turistico?salida=3». Nada que salga afuera. */
const INTERNA = /^\/(?![/\\])[\w\-./?=&%~]{0,200}$/;

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
/** Texto de una línea, sin caracteres de control y acotado. */
export function textoLimpio(x: unknown, max: number): string {
  if (typeof x !== "string") return "";
  const s = Array.from(x.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim());
  return s.length > max ? `${s.slice(0, max - 1).join("")}…` : s.join("");
}
const numero = (x: unknown, min: number, max: number) => (typeof x === "number" && Number.isFinite(x) && x >= min && x <= max ? x : undefined);
const punto = (x: unknown) => {
  const o = obj(x);
  const p = o && { lat: Number(o.lat), lng: Number(o.lng) };
  return p && enTucuman(p) ? p : undefined;
};

function leerClima(x: unknown): PronosticoDia | undefined {
  const o = obj(x);
  if (!o || !CIELOS.includes(o.estado as EstadoDelCielo) || !ICONOS_CIELO.includes(o.icono as string)) return undefined;
  const min = numero(o.min, -20, 55);
  const max = numero(o.max, -20, 55);
  const lluvia = numero(o.lluvia, 0, 100);
  return min === undefined || max === undefined || lluvia === undefined ? undefined
    : { estado: o.estado as EstadoDelCielo, icono: o.icono as string, min: Math.round(min), max: Math.round(max), lluvia: Math.round(lluvia) };
}

function leerActividad(x: unknown): ActividadPlan | null {
  const o = obj(x);
  const titulo = textoLimpio(o?.titulo, 140);
  if (!o || !titulo || !MOMENTOS.includes(o.momento as Momento)) return null;
  const a: ActividadPlan = { momento: o.momento as Momento, titulo, detalle: textoLimpio(o.detalle, 500) };
  if (typeof o.url === "string" && INTERNA.test(o.url)) a.url = o.url;
  if (TIPOS.includes(o.tipo as TipoItem)) a.tipo = o.tipo as TipoItem;
  if (typeof o.hora === "string" && HORA.test(o.hora)) a.hora = o.hora;
  const p = punto(o.coordenadas);
  if (p) a.coordenadas = p;
  if (o.aireLibre === true) a.aireLibre = true;
  const horario = textoLimpio(o.fueraDeHorario, 160);
  if (horario) a.fueraDeHorario = horario;
  return a;
}

/** Los alojamientos del Ente que se pueden nombrar (por id): de ahí salen nombre, tipo y ubicación, no de lo que llega. */
export type AlojamientoConocido = { id: string; nombre: string; tipo: TipoAlojamiento; estrellas: number; direccion?: string; lat?: number; lng?: number };

/**
 * Lee una visita para compartir. Null si no es una visita (sin días, fechas desordenadas, más de una semana).
 * Las actividades que no se entienden se dejan afuera; el resto queda igual.
 */
export function leerVisitaCompartida(x: unknown, alojamientos: Map<string, AlojamientoConocido>): Plan | null {
  const o = obj(x);
  if (!o || !Array.isArray(o.dias) || !o.dias.length || o.dias.length > 7) return null;
  const dias: DiaPlan[] = [];
  for (const y of o.dias) {
    const d = obj(y);
    if (!d || typeof d.fecha !== "string" || !FECHA.test(d.fecha) || Number.isNaN(Date.parse(`${d.fecha}T12:00:00Z`))) return null;
    if (dias.length && d.fecha <= dias.at(-1)!.fecha) return null;
    const actividades = (Array.isArray(d.actividades) ? d.actividades : []).slice(0, 10).map(leerActividad).filter((a): a is ActividadPlan => !!a);
    const dia: DiaPlan = { fecha: d.fecha, titulo: textoLimpio(d.titulo, 140), actividades };
    const clima = leerClima(d.clima);
    if (clima) dia.clima = clima;
    dias.push(dia);
  }
  const titulo = textoLimpio(o.titulo, 140);
  if (!titulo) return null;
  const plan: Plan = {
    titulo,
    resumen: textoLimpio(o.resumen, 600),
    dias,
    consejos: (Array.isArray(o.consejos) ? o.consejos : []).slice(0, 6).map((c) => textoLimpio(c, 300)).filter(Boolean),
    conIA: o.conIA === true,
  };
  const sugeridos: SugerenciaAlojamiento[] = [];
  for (const y of Array.isArray(o.alojamientos) ? o.alojamientos.slice(0, 6) : []) {
    const s = obj(y);
    const a = typeof s?.id === "string" ? alojamientos.get(s.id) : undefined;
    const metros = numero(s?.metros, 0, 50_000);
    if (a && metros !== undefined && !sugeridos.some((z) => z.id === a.id)) {
      sugeridos.push({ id: a.id, nombre: a.nombre, tipo: a.tipo, estrellas: a.estrellas, ...(a.direccion ? { direccion: a.direccion } : {}), metros: Math.round(metros / 50) * 50 });
    }
  }
  if (sugeridos.length) plan.alojamientos = sugeridos;
  const b = obj(o.base);
  const base = typeof b?.id === "string" ? alojamientos.get(b.id) : undefined;
  if (base && base.lat !== undefined && base.lng !== undefined && enTucuman({ lat: base.lat, lng: base.lng })) {
    plan.base = { id: base.id, nombre: base.nombre, lat: base.lat, lng: base.lng } satisfies Base;
  }
  return plan;
}

/** La misma visita da el mismo texto (para su código): las claves en orden fijo. */
export const textoCanonico = (plan: Plan) => JSON.stringify(plan);
