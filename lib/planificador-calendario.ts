/**
 * La visita del planificador como calendario (.ics, RFC 5545): un evento por actividad, para sumarla a Google
 * Calendar, Apple o Outlook. Lo arma el navegador con la visita que ya tiene: no pasa por el servidor.
 *
 * Las actividades sin hora van a una hora aproximada de su momento del día (y lo dicen); las que caen en el mismo
 * momento se ponen una después de la otra. Tucumán está en UTC−3 todo el año (sin horario de verano): las horas se
 * escriben en UTC para que cualquier calendario las muestre bien.
 */
import type { Momento, Plan } from "./planificador";

/** Cuándo arranca cada momento del día si la actividad no tiene hora, y cuánto se le reserva a cada una. */
const INICIO: Record<Momento, number> = { manana: 10 * 60, mediodia: 13 * 60, tarde: 16 * 60 + 30, noche: 20 * 60 + 30 };
const DURACION = 90;
const UTC_TUCUMAN = -3;

export type OpcionesCalendario = {
  /** Para las direcciones del sitio («/lugares/x» → «https://…/lugares/x»). */
  enSitio: (url: string) => string;
  /** El texto que se agrega a las actividades sin hora («Horario aproximado…»). */
  horaAprox: string;
  ahora?: Date;
};

const dosCifras = (n: number) => String(n).padStart(2, "0");
/** «20261209T130000Z» para un día y unos minutos desde la medianoche de Tucumán. */
function enUtc(fecha: string, minutos: number): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const x = new Date(Date.UTC(a, m - 1, d, 0, minutos - UTC_TUCUMAN * 60));
  return `${x.getUTCFullYear()}${dosCifras(x.getUTCMonth() + 1)}${dosCifras(x.getUTCDate())}T${dosCifras(x.getUTCHours())}${dosCifras(x.getUTCMinutes())}00Z`;
}
const sello = (x: Date) => `${x.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;

/** Texto de una propiedad: sin saltos ni separadores sueltos. */
export const escaparIcs = (texto: string) =>
  texto.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Las líneas de más de 75 bytes se parten (la continuación empieza con un espacio), sin cortar un carácter. */
export function plegarIcs(linea: string): string {
  const bytes = (c: string) => new TextEncoder().encode(c).length;
  const partes: string[] = [];
  let actual = "";
  let largo = 0;
  for (const c of linea) {
    const b = bytes(c);
    const tope = partes.length ? 74 : 75;
    if (largo + b > tope) { partes.push(actual); actual = ""; largo = 0; }
    actual += c;
    largo += b;
  }
  partes.push(actual);
  return partes.join("\r\n ");
}

/** Un número corto y estable para el UID de cada evento (si se vuelve a importar, se actualiza y no se duplica). */
function huella(texto: string): string {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export function calendarioDeLaVisita(plan: Plan, o: OpcionesCalendario): string {
  const ahora = sello(o.ahora ?? new Date());
  const lineas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Municipalidad de San Miguel de Tucuman//Planifica tu visita//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${escaparIcs(plan.titulo)}`];
  for (const d of plan.dias) {
    // Dónde quedó cada momento del día: la siguiente actividad sin hora de ese momento va después.
    const libre: Partial<Record<Momento, number>> = {};
    d.actividades.forEach((a, j) => {
      const hora = a.hora?.match(/^(\d{1,2}):(\d{2})$/);
      const desde = hora ? Number(hora[1]) * 60 + Number(hora[2]) : libre[a.momento] ?? INICIO[a.momento];
      if (!hora) libre[a.momento] = desde + DURACION;
      const descripcion = [a.detalle, a.url ? o.enSitio(a.url) : "", hora ? "" : o.horaAprox].filter(Boolean).join("\n\n");
      lineas.push(
        "BEGIN:VEVENT",
        `UID:${d.fecha}-${j}-${huella(`${a.titulo}|${a.url ?? ""}`)}@planifica.turismo.smt`,
        `DTSTAMP:${ahora}`,
        `DTSTART:${enUtc(d.fecha, desde)}`,
        `DTEND:${enUtc(d.fecha, desde + DURACION)}`,
        `SUMMARY:${escaparIcs(a.titulo)}`,
      );
      if (descripcion) lineas.push(`DESCRIPTION:${escaparIcs(descripcion)}`);
      if (a.url) lineas.push(`URL:${o.enSitio(a.url)}`);
      lineas.push(`LOCATION:${escaparIcs(`${a.titulo}, San Miguel de Tucumán`)}`);
      if (a.coordenadas) lineas.push(`GEO:${a.coordenadas.lat.toFixed(6)};${a.coordenadas.lng.toFixed(6)}`);
      lineas.push("TRANSP:TRANSPARENT", "END:VEVENT");
    });
  }
  lineas.push("END:VCALENDAR");
  return `${lineas.map(plegarIcs).join("\r\n")}\r\n`;
}
