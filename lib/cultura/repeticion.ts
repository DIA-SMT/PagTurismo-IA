/**
 * Actividades que se repiten cada semana («todos los lunes y miércoles de enero, de 9:30 a 11:30»).
 *
 * En el panel se elige días, período y horario, y se arman las fechas de una vez. Cada una queda como una fecha
 * común: si una se suspende, se cambia solo esa. En el sitio se hace el camino inverso: de las fechas se arma
 * «Lunes y miércoles · hasta el 27 de enero», y la actividad ocupa una tarjeta y no ocho.
 *
 * Sin dependencias del servidor: lo usan el panel, el sitio y las pruebas.
 */

import { aInstante, diaLocal, esFechaValida, fechaAnual, horaDeTarjeta, soloDia } from "../fechas.ts";
import { LOCALE, type Idioma } from "../i18n/config.ts";
import type { Ocurrencia } from "../tipos.ts";

/** Las que acepta una ficha (lib/admin/limpiar.ts). */
export const MAX_FECHAS = 200;

/** De lunes a domingo, con el número de Date.getUTCDay (0 = domingo). */
export const DIAS_SEMANA = [
  { dia: 1, corto: "Lun", nombre: "lunes" }, { dia: 2, corto: "Mar", nombre: "martes" }, { dia: 3, corto: "Mié", nombre: "miércoles" },
  { dia: 4, corto: "Jue", nombre: "jueves" }, { dia: 5, corto: "Vie", nombre: "viernes" }, { dia: 6, corto: "Sáb", nombre: "sábado" },
  { dia: 0, corto: "Dom", nombre: "domingo" },
];

export type Repeticion = { dias: number[]; desde: string; hasta: string; horaInicio: string; horaFin: string };
export type FechaArmada = { inicio: string; fin?: string };

const aUtc = (dia: string) => Date.parse(`${dia}T00:00:00Z`);
/** Día de la semana de una fecha local `AAAA-MM-DD`, sin pasar por ninguna zona horaria. */
export const diaDeLaSemana = (dia: string) => new Date(aUtc(dia)).getUTCDay();
const HORA = /^\d{2}:\d{2}$/;

/** Las fechas de la repetición, o qué falta para poder armarlas. */
export function armarFechas(r: Repeticion): { fechas: FechaArmada[] } | { falta: string } {
  if (!r.dias.length) return { falta: "Elegí al menos un día de la semana." };
  if (!soloDia(r.desde) || !soloDia(r.hasta)) return { falta: "Completá desde y hasta qué día se repite." };
  if (r.hasta < r.desde) return { falta: "«Hasta» es anterior a «Desde»." };
  if (!HORA.test(r.horaInicio)) return { falta: "Completá la hora de inicio." };
  if (r.horaFin && r.horaFin <= r.horaInicio) return { falta: "La hora de fin tiene que ser posterior a la de inicio." };
  const fechas: FechaArmada[] = [];
  for (let t = aUtc(r.desde); t <= aUtc(r.hasta); t += 86_400_000) {
    const d = new Date(t);
    if (!r.dias.includes(d.getUTCDay())) continue;
    if (fechas.length === MAX_FECHAS) return { falta: `Son más de ${MAX_FECHAS} fechas: achicá el período.` };
    const dia = d.toISOString().slice(0, 10);
    fechas.push({ inicio: `${dia}T${r.horaInicio}`, ...(HORA.test(r.horaFin) ? { fin: `${dia}T${r.horaFin}` } : {}) });
  }
  return fechas.length ? { fechas } : { falta: "En ese período no cae ninguno de los días elegidos." };
}

type Fila = Record<string, unknown>;

/**
 * Suma las fechas a las que ya estaban, en orden y sin repetir: si una ya estaba cargada a esa hora queda como está
 * (con su estado y su nota) y, si no tenía fin, se le pone. Las filas vacías se van: un evento nuevo ya
 * empieza con una, que solo dice «confirmado».
 */
export function sumarFechas(filas: Fila[], nuevas: FechaArmada[]): Fila[] {
  const porInicio = new Map(nuevas.map((n) => [n.inicio, n]));
  const quedan = filas.filter((f) => Object.entries(f ?? {}).some(([campo, v]) => campo !== "estado" && v !== undefined && v !== "")).map((f) => {
    const n = porInicio.get(String(f.inicio ?? ""));
    if (!n) return f;
    porInicio.delete(n.inicio);
    return f.fin || !n.fin ? f : { ...f, fin: n.fin };
  });
  // La sede escrita en la primera fecha vale para las que se suman.
  const sede = quedan[0]?.sede;
  return [...quedan, ...[...porInicio.values()].map((n) => ({ ...n, estado: "confirmado", ...(sede ? { sede } : {}) }))]
    .sort((a, b) => String((a as Fila).inicio ?? "9").localeCompare(String((b as Fila).inicio ?? "9")));
}

/* ---- Cómo se cuenta en el sitio ---- */

/** Índice de Date.getUTCDay. «Sueltos»: «Lunes y miércoles»; «rango»: «De lunes a viernes». */
const NOMBRES: Record<Idioma, { sueltos: string[]; rango: string[]; de: (a: string, b: string) => string; todos: string; hasta: (f: string) => string }> = {
  es: {
    sueltos: ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"],
    rango: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"],
    de: (a, b) => `de ${a} a ${b}`, todos: "todos los días", hasta: (f) => `hasta el ${f}`,
  },
  en: {
    sueltos: ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"],
    rango: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    de: (a, b) => `${a} to ${b}`, todos: "every day", hasta: (f) => `until ${f}`,
  },
  pt: {
    sueltos: ["domingos", "segundas", "terças", "quartas", "quintas", "sextas", "sábados"],
    rango: ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"],
    de: (a, b) => `de ${a} a ${b}`, todos: "todos os dias", hasta: (f) => `até ${f}`,
  },
};

function nombrarDias(dias: number[], idioma: Idioma): string {
  const n = NOMBRES[idioma];
  if (dias.length === 7) return n.todos;
  // De lunes (1) a domingo (7).
  const orden = dias.map((d) => d || 7).sort((a, b) => a - b);
  const seguidos = orden.length > 2 && orden.at(-1)! - orden[0] === orden.length - 1;
  if (seguidos) return n.de(n.rango[orden[0] % 7], n.rango[orden.at(-1)! % 7]);
  return new Intl.ListFormat(LOCALE[idioma].intl, { type: "conjunction" }).format(orden.map((d) => n.sueltos[d % 7]));
}

export type Serie = { dias: string; horario: string; hasta: string };

/**
 * Si las fechas por venir son una actividad semanal (los mismos días, a la misma hora), cómo se cuenta. Si no lo son
 * —una obra con dos funciones, algo mensual, horarios distintos— no devuelve nada y cada fecha va por su lado.
 */
export function describirSerie(ocurrencias: Pick<Ocurrencia, "inicio" | "fin" | "estado">[], idioma: Idioma): Serie | undefined {
  const fechas = ocurrencias.filter((o) => o.estado === "confirmado" && esFechaValida(o.inicio) && !soloDia(o.inicio))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  if (fechas.length < 3) return undefined;
  const horarios = new Set(fechas.map((o) => `${o.inicio.slice(11)}-${o.fin?.slice(11) ?? ""}`));
  if (horarios.size > 1 || fechas.some((o) => o.fin && o.fin.slice(0, 10) !== o.inicio.slice(0, 10))) return undefined;
  const dias = fechas.map((o) => o.inicio.slice(0, 10));
  const deLaSemana = [...new Set(dias.map(diaDeLaSemana))];
  // Los días elegidos que hay entre la primera y la última: con feriados de por medio sigue siendo semanal; una vez por mes, no.
  let posibles = 0;
  for (let t = aUtc(dias[0]); t <= aUtc(dias.at(-1)!); t += 86_400_000) if (deLaSemana.includes(new Date(t).getUTCDay())) posibles++;
  if (dias.at(-1)! < diaLocal(aInstante(dias[0]) + 7.5 * 86_400_000) || new Set(dias).size < posibles * 0.6) return undefined;
  const [, mes, dia] = dias.at(-1)!.split("-").map(Number);
  const nombre = nombrarDias(deLaSemana, idioma);
  return {
    dias: nombre.charAt(0).toUpperCase() + nombre.slice(1),
    horario: horaDeTarjeta(fechas[0].inicio, idioma, fechas[0].fin),
    hasta: NOMBRES[idioma].hasta(fechaAnual(mes, dia, idioma)),
  };
}
