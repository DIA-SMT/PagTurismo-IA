import { NextResponse } from "next/server";

import archivoAlojamientos from "@/datos/turismo/alojamientos.json";
import { busesDisponible } from "@/lib/buses/db";
import { preferredShiftOptions } from "@/lib/buses/educational-bus-requests";
import { getActiveEducationalCircuits } from "@/lib/buses/educational-circuits-server";
import { getEducationalSettings } from "@/lib/buses/educational-settings-server";
import { datosDelBusParaMigue } from "@/lib/buses/migue";
import { leerContenido } from "@/lib/datos";
import { CENTROS_TALLERES, TALLERES } from "@/lib/cultura/datos-talleres";
import { DISCIPLINAS } from "@/lib/cultura/talleres";
import { programas } from "@/lib/i18n/textos/programas";
import { talleres as textosTalleres } from "@/lib/i18n/textos/talleres";
import { fichaDeAlojamientos, fichasDeProgramas, fichasDeTalleres, fichasDelBus, filtrosParaMigue, paraMigue, type FiltrosMigue } from "@/lib/migue";
import type { ArchivoAlojamientos } from "@/lib/turismo/alojamientos";

/**
 * GET /api/migue/contenido — el contenido publicado del sitio, en texto, para Migue (el
 * asistente de la Municipalidad que atiende el chat del sitio). Ver lib/migue.ts.
 *
 * Es público como el sitio: no trae nada que no esté ya a la vista. Nunca trae borradores,
 * aunque quien pida tenga sesión en el panel. Migue lo guarda unos minutos y el servidor lo sirve
 * desde la caché otros cinco, así cada mensaje del chat no consulta la base.
 *
 * Portal unificado: suma la agenda cultural (eventos con fecha en los próximos 120 días), los
 * espacios y el Bus Turístico con sus cupos reales del momento. Si la base del bus no responde,
 * el resto sale igual y `general` lo aclara para que Migue no invente disponibilidad.
 *
 * Además: los programas de Gestión Cultural, los alojamientos y `filtros`, los valores que Migue
 * puede poner en los botones con filtros (/agenda?categoria=…, /talleres?centro=…) y si el Bus
 * Educativo acepta solicitudes online.
 */
export const dynamic = "force-dynamic";

/** El Bus Educativo: si el formulario acepta pedidos ahora y con qué circuitos. Sin base, cerrado. */
async function educativoParaMigue(): Promise<FiltrosMigue["educativo"]> {
  const turnos = preferredShiftOptions.map((o) => ({ id: o.value, nombre: o.label }));
  if (!busesDisponible()) return { online: false, circuitos: [], turnos };
  const [ajustes, circuitos] = await Promise.all([
    getEducationalSettings().catch(() => null),
    getActiveEducationalCircuits().catch(() => []),
  ]);
  return {
    online: ajustes?.publicRequestsEnabled === true,
    circuitos: circuitos.map((k) => ({ slug: k.slug, nombre: k.name })),
    turnos,
  };
}

export async function GET() {
  // En español: Migue contesta en el idioma en que le escriben, y el chat traduce los botones.
  const [contenido, bus, educativo] = await Promise.all([leerContenido(false, "es"), datosDelBusParaMigue(), educativoParaMigue()]);
  const datos = paraMigue(contenido);
  datos.fichas.push(...fichasDeTalleres(TALLERES.talleres, CENTROS_TALLERES));
  datos.fichas.push({ tipo: "página", titulo: "Talleres en los centros culturales", url: "/talleres", texto: "Los talleres anuales de los cuatro centros culturales, con filtros por centro, día y disciplina, y dónde inscribirse." });
  const p = programas.es;
  datos.fichas.push(...fichasDeProgramas([
    { nombre: p.crearEncuentro.nombre, bajada: p.crearEncuentro.bajada, detalle: p.crearEncuentro.objetivo },
    { nombre: p.culturaJoven.nombre, bajada: p.culturaJoven.bajada, detalle: p.culturaJoven.objetivo },
  ]));
  const alojamientos = archivoAlojamientos as ArchivoAlojamientos;
  datos.fichas.push(fichaDeAlojamientos(alojamientos.alojamientos, alojamientos.fuente));
  if (bus) {
    datos.fichas.push(...fichasDelBus(bus.circuitos, bus.salidas));
  } else {
    datos.general += "\nBus Turístico: en este momento no se pueden consultar los cupos. Indicá la página /bus-turistico para ver salidas y reservar; no confirmes disponibilidad.";
  }
  datos.general += educativo.online
    ? "\nBus Educativo: las solicitudes online están habilitadas en /bus-educativo (con la nota modelo en .docx)."
    : "\nBus Educativo: las solicitudes online están momentáneamente deshabilitadas; consultas a turismo@smt.gob.ar.";
  datos.filtros = filtrosParaMigue({
    categoriasAgenda: contenido.categoriasAgenda,
    centros: CENTROS_TALLERES,
    disciplinas: DISCIPLINAS.map((id) => ({ id, nombre: textosTalleres.es.disciplinas[id] })),
    educativo,
    temasPlanifica: contenido.categorias.map((k) => ({ id: k.id, titulo: k.titulo })),
  });
  return NextResponse.json(datos, {
    headers: {
      // Con cupos en el contenido, la caché es más corta: un minuto, y hasta cinco mientras se renueva.
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
