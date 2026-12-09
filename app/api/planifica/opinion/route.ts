import { NextRequest, NextResponse } from "next/server";

import { crearLimitador } from "@/lib/buses/reglas";
import { registrarOpinion } from "@/lib/planificador-servidor";

/**
 * POST /api/planifica/opinion — «¿Te sirvió esta visita?». Cuerpo: `{ util, conIA, idioma }`. Se cuenta para el
 * tablero del panel; no se guarda nada de la persona (ni la visita ni desde dónde respondió).
 */
export const dynamic = "force-dynamic";

const porIp = crearLimitador(10, 10 * 60 * 1000);
const ipDe = (r: NextRequest) => r.headers.get("x-real-ip") || r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip";
const sinCache = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "pedido" }, { status: 400, headers: sinCache });
  }
  const idioma = cuerpo?.idioma;
  if (typeof cuerpo?.util !== "boolean" || typeof cuerpo.conIA !== "boolean" || (idioma !== "es" && idioma !== "en" && idioma !== "pt")) {
    return NextResponse.json({ error: "pedido" }, { status: 400, headers: sinCache });
  }
  if (!porIp(ipDe(request))) return NextResponse.json({ error: "limite" }, { status: 429, headers: sinCache });
  const ok = await registrarOpinion({ util: cuerpo.util, conIA: cuerpo.conIA, idioma });
  return NextResponse.json({ ok }, { status: ok ? 200 : 503, headers: sinCache });
}
