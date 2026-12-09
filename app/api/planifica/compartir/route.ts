import { NextRequest, NextResponse } from "next/server";

import { crearLimitador } from "@/lib/buses/reglas";
import { guardarVisitaCompartida } from "@/lib/planificador-servidor";

/**
 * POST /api/planifica/compartir — guarda la visita para compartirla por enlace (/planifica?visita=código) y devuelve
 * el código. Cuerpo: `{ plan }`, la visita tal como se ve. Se revisa campo por campo (lib/planificador-compartir.ts):
 * textos acotados y enlaces solo dentro del sitio. La misma visita da el mismo código.
 */
export const dynamic = "force-dynamic";

const porIp = crearLimitador(20, 10 * 60 * 1000);
const ipDe = (r: NextRequest) => r.headers.get("x-real-ip") || r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip";
const sinCache = { "Cache-Control": "no-store" };
const MAX_BYTES = 64 * 1024;

export async function POST(request: NextRequest) {
  if (!porIp(ipDe(request))) return NextResponse.json({ error: "limite" }, { status: 429, headers: sinCache });
  let cuerpo: { plan?: unknown };
  try {
    const texto = await request.text();
    if (texto.length > MAX_BYTES) return NextResponse.json({ error: "grande" }, { status: 413, headers: sinCache });
    cuerpo = JSON.parse(texto) as { plan?: unknown };
  } catch {
    return NextResponse.json({ error: "pedido" }, { status: 400, headers: sinCache });
  }
  const r = await guardarVisitaCompartida(cuerpo?.plan);
  if ("error" in r) return NextResponse.json(r, { status: r.error === "base" ? 503 : 400, headers: sinCache });
  return NextResponse.json(r, { headers: sinCache });
}
