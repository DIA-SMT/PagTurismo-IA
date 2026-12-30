/**
 * Las salidas del Bus Turístico dentro de la agenda cultural. Salen solas de «Salidas y reservas»: nadie las
 * vuelve a cargar como eventos. Si una salida se cancela o cambia de horario, la agenda la sigue.
 * Función pura, con pruebas en tests/buses-agenda.test.ts. Sin dependencias del servidor.
 */

import { normalizar } from "../buscar.ts";
import type { OcurrenciaAgenda } from "../cultura/agenda.ts";
import type { CircuitoMigue, SalidaMigue } from "../migue.ts";

const FOTOS = "/fotos/bus";

/** Los circuitos no tienen foto en el panel: estas son las que Cultura usaba para cada recorrido en la agenda. */
const FOTO_CIRCUITO: Record<string, string> = {
  "luces-de-mi-ciudad": "luces", "nocturno-recordar": "recordar", "ruta-milanga": "milanesa", "ruta-empanada": "empanada",
  religioso: "religioso", "acento-frances": "nocturno", "museo-cielo-abierto": "esculturas",
};
/** La de un circuito sin foto propia, según cómo se recorre. En bici no hay: queda la predeterminada de la agenda. */
const FOTO_MODALIDAD: Record<string, string> = { bus: "bus", walking: "a-pie" };

const COMUNES = new Set(["circuito", "turistico", "ciudad", "tucuman", "paseo", "tour"]);
const palabras = (texto: string) => normalizar(texto).split(/[^a-z0-9]+/).filter((p) => p.length > 3 && !COMUNES.has(p));

/** ¿Ya hay un evento cargado a mano para esta salida? Mismo día y hora, y un título de recorrido que la nombra. */
function cargadaAMano(inicio: string, nombre: string, eventos: OcurrenciaAgenda[]): boolean {
  const propias = palabras(nombre);
  return eventos.some((e) => {
    if (e.inicio.slice(0, 16) !== inicio || !/turistic|circuito/.test(normalizar(e.titulo))) return false;
    const suyas = palabras(e.titulo);
    return propias.some((p) => suyas.includes(p));
  });
}

/**
 * Los eventos y las salidas del bus en una sola lista. Recibe los eventos para no repetir una salida que
 * alguien ya cargó a mano (queda la cargada). Sin datos del bus, devuelve los eventos tal cual.
 */
export function agendaConBus(
  eventos: OcurrenciaAgenda[],
  bus: { circuitos: CircuitoMigue[]; salidas: SalidaMigue[] } | null,
  { idioma, nombreBus }: { idioma: string; nombreBus: string },
): OcurrenciaAgenda[] {
  if (!bus?.salidas.length) return eventos;
  const circuitos = new Map(bus.circuitos.map((k) => [k.slug, k]));
  const salidas: OcurrenciaAgenda[] = [];
  for (const s of bus.salidas) {
    const circuito = s.circuito ? circuitos.get(s.circuito) : undefined;
    const inicio = `${s.fecha}T${s.hora.slice(0, 5)}`;
    if (cargadaAMano(inicio, circuito?.nombre ?? s.titulo, eventos)) continue;
    const modalidad = circuito?.modalidad ?? "bus";
    // Como en /bus-turistico: los circuitos están en español e inglés.
    const nombre = (idioma === "en" && circuito?.nombreEn) || circuito?.nombre || s.titulo;
    const foto = (s.circuito && FOTO_CIRCUITO[s.circuito]) || FOTO_MODALIDAD[modalidad];
    const libres = Math.max(0, s.cupo - s.reservadas);
    salidas.push({
      evento: `salida-bus-${s.id ?? inicio}`, inicio, estado: "confirmado", enCurso: false,
      titulo: modalidad === "bus" ? `${nombreBus}: ${nombre.replace(/^bus\s+/i, "")}` : nombre,
      // Con lugar, esa salida queda elegida en el formulario de reserva; completa, se ven las demás.
      url: s.id && libres ? `/bus-turistico?salida=${s.id}` : "/bus-turistico",
      resumen: (idioma === "en" && circuito?.resumenEn) || circuito?.resumen || undefined,
      lugar: s.punto?.trim() || undefined,
      rubros: ["turismo"], area: "turismo", gratis: true, destacado: false, fueraDeLaCiudad: false,
      imagen: foto ? { src: `${FOTOS}/${foto}.webp`, alt: "" } : undefined,
      costo: { modalidad: "gratis" },
      reserva: { libres },
    });
  }
  return [...eventos, ...salidas].sort((a, b) => a.inicio.localeCompare(b.inicio));
}
