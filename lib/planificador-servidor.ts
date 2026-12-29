import "server-only";
import { createHash } from "node:crypto";

import { datosDelBusParaMigue } from "@/lib/buses/migue";
import { leerContenido, ocurrenciasDeAgenda } from "@/lib/datos";
import { consultar } from "@/lib/db";
import { armarCatalogo, hoyEnTucuman, leerPedido, sumarDias, type ItemCatalogo, type PedidoPlan, type Plan } from "@/lib/planificador";
import { DIAS_DESPUES, ID_VISITA, leerVisitaCompartida, textoCanonico, type AlojamientoConocido } from "@/lib/planificador-compartir";
import type { ArchivoAlojamientos } from "@/lib/turismo/alojamientos";
import archivoAlojamientos from "@/datos/turismo/alojamientos.json";

/**
 * Lo que comparten las rutas del planificador (/api/planifica/…): leer el pedido y armar el catálogo del viaje
 * con lo publicado (como visitante) y los cupos del Bus Turístico de este momento.
 */
export async function pedidoYCatalogo(cuerpo: unknown): Promise<{ pedido: PedidoPlan; catalogo: ItemCatalogo[]; temas: Map<string, string> } | { error: string }> {
  const idioma = (cuerpo as { idioma?: unknown } | null)?.idioma;
  const c = await leerContenido(false, idioma === "en" || idioma === "pt" ? idioma : "es");
  const leido = leerPedido(cuerpo, c.categorias.map((k) => k.id), hoyEnTucuman());
  if ("error" in leido) return leido;
  const bus = await datosDelBusParaMigue();
  const catalogo = armarCatalogo({
    lugares: c.lugares, experiencias: c.experiencias, recorridos: c.recorridos, platos: c.platos, escapadas: c.escapadas,
    agenda: ocurrenciasDeAgenda(c, Date.now(), { conTalleres: true }), salidas: bus?.salidas ?? [], circuitos: new Map((bus?.circuitos ?? []).map((k) => [k.slug, k.nombre])),
  }, leido.pedido);
  return { pedido: leido.pedido, catalogo, temas: new Map(c.categorias.map((k) => [k.id, k.titulo])) };
}

/**
 * Cuenta cada visita armada y si salió con IA, para el tablero del panel (en diciembre de 2026 la IA estuvo caída
 * semanas sin que se notara). Nada de la persona: ni lo que escribió ni desde dónde lo pidió. Si falla, no molesta.
 */
export async function registrarUso(u: { conIA: boolean; modelo: string | null; dias: number; idioma: string; ms: number }) {
  try {
    await consultar({ rol: "servicio" }, "insert into public.planificador_uso (con_ia, modelo, dias, idioma, ms) values ($1, $2, $3, $4, $5)",
      [u.conIA, u.modelo, u.dias, u.idioma, Math.round(u.ms)]);
  } catch (e) {
    console.error("Planificador: no se pudo registrar el uso.", e instanceof Error ? e.message : e);
  }
}

/** «¿Te sirvió esta visita?»: sí o no, con o sin IA y el idioma. Nada de la persona. Si falla, no molesta. */
export async function registrarOpinion(o: { util: boolean; conIA: boolean; idioma: string }): Promise<boolean> {
  try {
    await consultar({ rol: "servicio" }, "insert into public.planificador_opinion (util, con_ia, idioma) values ($1, $2, $3)", [o.util, o.conIA, o.idioma]);
    return true;
  } catch (e) {
    console.error("Planificador: no se pudo registrar la opinión.", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Los alojamientos del Ente por id (para las visitas compartidas: el nombre y la ubicación salen de acá). */
const ALOJAMIENTOS = new Map<string, AlojamientoConocido>((archivoAlojamientos as ArchivoAlojamientos).alojamientos.map((a) => [a.id, {
  id: a.id, nombre: a.nombre, tipo: a.tipo, estrellas: a.estrellas, direccion: a.direccion, lat: a.coordenadas?.lat, lng: a.coordenadas?.lng,
}]));

/**
 * Guarda una visita para compartirla y devuelve su código. La visita se vuelve a leer campo por campo; el código sale
 * de su contenido (la misma visita, el mismo código: no se guarda dos veces). Null si no es una visita válida.
 */
export async function guardarVisitaCompartida(cuerpo: unknown): Promise<{ id: string } | { error: "visita" | "base" }> {
  const plan = leerVisitaCompartida(cuerpo, ALOJAMIENTOS);
  if (!plan || !plan.dias.some((d) => d.actividades.length)) return { error: "visita" };
  const texto = textoCanonico(plan);
  const id = createHash("sha256").update(texto).digest("base64url").slice(0, 12);
  const vence = sumarDias(plan.dias.at(-1)!.fecha, DIAS_DESPUES);
  try {
    await consultar({ rol: "servicio" },
      "insert into public.planificador_compartida (id, vence, plan) values ($1, $2, $3::text::jsonb) on conflict (id) do nothing", [id, vence, texto]);
    return { id };
  } catch (e) {
    console.error("Planificador: no se pudo guardar la visita compartida.", e instanceof Error ? e.message : e);
    return { error: "base" };
  }
}

/** Una visita compartida por su código, si existe y no venció. Null si no (o si no se pudo leer). */
export async function visitaCompartida(id: string | undefined): Promise<Plan | null> {
  if (!id || !ID_VISITA.test(id)) return null;
  try {
    const [r] = await consultar<{ plan: unknown }>({ rol: "servicio" },
      "select plan from public.planificador_compartida where id = $1 and vence >= $2::date", [id, hoyEnTucuman()]);
    const plan = r?.plan === undefined ? null : typeof r.plan === "string" ? JSON.parse(r.plan) : r.plan;
    return plan ? leerVisitaCompartida(plan, ALOJAMIENTOS) : null;
  } catch (e) {
    console.error("Planificador: no se pudo leer la visita compartida.", e instanceof Error ? e.message : e);
    return null;
  }
}

export type UsoPlanificador = {
  /** Visitas armadas en los últimos 7 días, y cuántas con IA. */
  visitas: number;
  conIA: number;
  /** Segundos que tarda, en promedio, una visita con IA (últimos 7 días). */
  segundosConIA: number | null;
  ultimaConIA: string | null;
  modelo: string | null;
  /** Las últimas tres visitas salieron sin IA: algo anda mal. */
  caida: boolean;
  /** «¿Te sirvió?» en los últimos 30 días: cuántos respondieron y cuántos dijeron que sí. */
  opiniones: number;
  utiles: number;
  /** Visitas compartidas por enlace en los últimos 30 días. */
  compartidas: number;
};

/** Cómo viene el planificador, para el tablero. Null si no se pudo leer. */
export async function usoDelPlanificador(): Promise<UsoPlanificador | null> {
  try {
    const [r] = await consultar<{ visitas: number; con_ia: number; ms: number | null; ultima: string | null; modelo: string | null; ultimas_sin_ia: boolean | null; ultimas: number }>(
      { rol: "servicio" },
      `select count(*) filter (where creado_at > now() - interval '7 days')::int as visitas,
              count(*) filter (where con_ia and creado_at > now() - interval '7 days')::int as con_ia,
              avg(ms) filter (where con_ia and creado_at > now() - interval '7 days') as ms,
              max(creado_at) filter (where con_ia)::text as ultima,
              (select modelo from public.planificador_uso where con_ia order by creado_at desc limit 1) as modelo,
              (select bool_and(not con_ia) from (select con_ia from public.planificador_uso order by creado_at desc limit 3) u) as ultimas_sin_ia,
              (select count(*)::int from (select 1 from public.planificador_uso order by creado_at desc limit 3) u) as ultimas
       from public.planificador_uso`,
    );
    const [o] = await consultar<{ opiniones: number; utiles: number; compartidas: number }>(
      { rol: "servicio" },
      `select (select count(*)::int from public.planificador_opinion where creado_at > now() - interval '30 days') as opiniones,
              (select count(*)::int from public.planificador_opinion where util and creado_at > now() - interval '30 days') as utiles,
              (select count(*)::int from public.planificador_compartida where creado_at > now() - interval '30 days') as compartidas`,
    );
    return {
      visitas: r.visitas, conIA: r.con_ia, segundosConIA: r.ms === null ? null : Math.round(Number(r.ms) / 1000),
      ultimaConIA: r.ultima, modelo: r.modelo, caida: r.ultimas === 3 && r.ultimas_sin_ia === true,
      opiniones: o.opiniones, utiles: o.utiles, compartidas: o.compartidas,
    };
  } catch (e) {
    console.error("Tablero: no se pudo leer el uso del planificador.", e instanceof Error ? e.message : e);
    return null;
  }
}
