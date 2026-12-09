import { NextRequest, NextResponse } from "next/server";

import { crearLimitador } from "@/lib/buses/reglas";
import { alertaDelDia, getPronostico } from "@/lib/clima";
import { alternativa, MOMENTOS, sumarDias, type Momento } from "@/lib/planificador";
import { pedidoYCatalogo } from "@/lib/planificador-servidor";
import { enTucuman, type Punto } from "@/lib/recorrido-a-pie";

/**
 * POST /api/planifica/alternativa — «Cambiar esta actividad»: otra opción para un momento de un día de la visita,
 * con las mismas respuestas del formulario. Sin IA (al instante y sin costo): ver `alternativa` en lib/planificador.ts.
 * Cuerpo: las respuestas del formulario más `fecha`, `momento` y `excluir` (las direcciones que ya están o se descartaron).
 * Con `cerca` (hasta dos puntos: la actividad de antes y la de después), «algo más cerca»: lo más cercano a ellos.
 * Respeta el pronóstico de ese día: con lluvia no ofrece nada al aire libre.
 */
export const dynamic = "force-dynamic";

const porIp = crearLimitador(60, 10 * 60 * 1000);
const ipDe = (r: NextRequest) => r.headers.get("x-real-ip") || r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip";
const sinCache = { "Cache-Control": "no-store" };
const MAX_EXCLUIR = 80;

export async function POST(request: NextRequest) {
  if (!porIp(ipDe(request))) return NextResponse.json({ error: "limite" }, { status: 429, headers: sinCache });
  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = (await request.json()) as Record<string, unknown>;
    if (!cuerpo || typeof cuerpo !== "object") throw new Error("pedido");
  } catch {
    return NextResponse.json({ error: "pedido" }, { status: 400, headers: sinCache });
  }
  const leido = await pedidoYCatalogo(cuerpo);
  if ("error" in leido) return NextResponse.json({ error: leido.error }, { status: 400, headers: sinCache });
  const { pedido, catalogo } = leido;

  const fecha = typeof cuerpo.fecha === "string" ? cuerpo.fecha : "";
  if (fecha < pedido.llegada || fecha > sumarDias(pedido.llegada, pedido.dias - 1)) return NextResponse.json({ error: "fecha" }, { status: 400, headers: sinCache });
  const momento = cuerpo.momento as Momento;
  if (!MOMENTOS.includes(momento)) return NextResponse.json({ error: "momento" }, { status: 400, headers: sinCache });
  const excluir = (Array.isArray(cuerpo.excluir) ? cuerpo.excluir : [])
    .filter((x): x is string => typeof x === "string" && x.length <= 300).slice(0, MAX_EXCLUIR);

  const cerca = (Array.isArray(cuerpo.cerca) ? cuerpo.cerca : []).slice(0, 2)
    .map((p) => ({ lat: Number((p as Punto)?.lat), lng: Number((p as Punto)?.lng) }))
    .filter(enTucuman);
  const alerta = alertaDelDia((await getPronostico()).get(fecha));

  return NextResponse.json({ actividad: alternativa(pedido, catalogo, { fecha, momento, excluir, alerta, cerca }) }, { headers: sinCache });
}
