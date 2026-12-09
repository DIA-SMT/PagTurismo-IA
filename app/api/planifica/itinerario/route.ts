import { NextRequest, NextResponse } from "next/server";

import archivoAlojamientos from "@/datos/turismo/alojamientos.json";
import { crearLimitador } from "@/lib/buses/reglas";
import { getPronostico } from "@/lib/clima";
import { planificador as textos } from "@/lib/i18n/textos/planificador";
import { armarPrompt, iaDisponible, pedirAlModelo, planSinIA, validarRespuesta, type Plan } from "@/lib/planificador";
import { pedidoYCatalogo, registrarUso } from "@/lib/planificador-servidor";
import { alojamientosCerca, type ArchivoAlojamientos } from "@/lib/turismo/alojamientos";

/**
 * POST /api/planifica/itinerario — arma una visita día por día (ver lib/planificador.ts).
 *
 * Público como el formulario: no guarda nada de la persona ni pide datos personales (solo se cuenta la visita y
 * si salió con IA, para el panel). Lee solo contenido publicado (como visitante) y los cupos del bus del momento.
 * La clave del modelo queda en el servidor. Cada pedido a la IA cuesta: hay un límite por conexión.
 */
export const dynamic = "force-dynamic";

const porIp = crearLimitador(8, 10 * 60 * 1000);
const ipDe = (r: NextRequest) => r.headers.get("x-real-ip") || r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip";
const sinCache = { "Cache-Control": "no-store" };
const ALOJAMIENTOS = (archivoAlojamientos as ArchivoAlojamientos).alojamientos;

export async function POST(request: NextRequest) {
  if (!porIp(ipDe(request))) return NextResponse.json({ error: "limite" }, { status: 429, headers: sinCache });
  const inicio = Date.now();

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return NextResponse.json({ error: "pedido" }, { status: 400, headers: sinCache });
  }
  const [leido, pronostico] = await Promise.all([pedidoYCatalogo(cuerpo), getPronostico()]);
  if ("error" in leido) return NextResponse.json({ error: leido.error }, { status: 400, headers: sinCache });
  const { pedido, catalogo, temas } = leido;

  let plan: Plan | null = null;
  let modelo: string | null = null;
  if (iaDisponible()) {
    plan = validarRespuesta(await pedirAlModelo(armarPrompt(pedido, catalogo, temas, pronostico), { alResponder: (m) => { modelo = m; } }), pedido, catalogo);
  }
  if (!plan) {
    const t = textos[pedido.idioma];
    plan = { ...planSinIA(pedido, catalogo, pronostico), titulo: t.tituloSinIA, resumen: t.resumenSinIA, consejos: [...t.consejosSinIA] };
  }
  // El pronóstico de cada día (los que entran en los próximos 16), para mostrarlo y avisar lluvia o calor.
  for (const d of plan.dias) { const p = pronostico.get(d.fecha); if (p) d.clima = p; }
  // Si pasa la noche: dónde alojarse cerca de lo que va a recorrer.
  if (pedido.dias >= 2) {
    const puntos = plan.dias.flatMap((d) => d.actividades.flatMap((a) => (a.coordenadas ? [a.coordenadas] : [])));
    plan.alojamientos = alojamientosCerca(puntos, ALOJAMIENTOS);
  }
  await registrarUso({ conIA: plan.conIA, modelo: plan.conIA ? modelo : null, dias: pedido.dias, idioma: pedido.idioma, ms: Date.now() - inicio });
  return NextResponse.json({ plan }, { headers: sinCache });
}
