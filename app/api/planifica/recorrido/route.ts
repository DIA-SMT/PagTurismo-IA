import { NextRequest, NextResponse } from "next/server";

import { crearLimitador } from "@/lib/buses/reglas";
import { leerOsrm, leerPuntos, textoDePuntos, urlOsrm, type RecorridoAPie } from "@/lib/recorrido-a-pie";

/**
 * GET /api/planifica/recorrido?p=lat,lng;lat,lng… — el camino a pie por las calles entre las paradas de un día de la
 * visita, para dibujarlo en el mapa y decir cuánto se camina entre una actividad y la siguiente.
 *
 * Lo calcula OSRM sobre OpenStreetMap (el servidor público de FOSSGIS, o el de RUTEO_A_PIE_URL). Solo viajan
 * coordenadas de lugares del portal (nada de la persona) y solo dentro de la ciudad: no es un pasamanos abierto.
 * Cada recorrido se guarda en memoria: las visitas repiten mucho los mismos lugares.
 */
export const dynamic = "force-dynamic";

const BASE = process.env.RUTEO_A_PIE_URL || "https://routing.openstreetmap.de/routed-foot/route/v1/foot";
const porIp = crearLimitador(120, 10 * 60 * 1000);
const ipDe = (r: NextRequest) => r.headers.get("x-real-ip") || r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip";
const MAX_CACHE = 500;
const cache = new Map<string, RecorridoAPie>();
const sinCache = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const puntos = leerPuntos(request.nextUrl.searchParams.get("p"));
  if (!puntos) return NextResponse.json({ error: "puntos" }, { status: 400, headers: sinCache });
  const clave = textoDePuntos(puntos);
  let recorrido = cache.get(clave);
  if (!recorrido) {
    if (!porIp(ipDe(request))) return NextResponse.json({ error: "limite" }, { status: 429, headers: sinCache });
    try {
      const r = await fetch(urlOsrm(BASE, puntos), {
        headers: { "User-Agent": "PortalCulturaSMT/1.0 (planificador de visitas)" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      recorrido = r.ok ? leerOsrm(await r.json(), puntos.length) ?? undefined : undefined;
    } catch {
      recorrido = undefined;
    }
    if (!recorrido) return NextResponse.json({ error: "sin-recorrido" }, { status: 502, headers: sinCache });
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
    cache.set(clave, recorrido);
  }
  // Las calles no cambian de un día para el otro: el navegador lo puede guardar.
  return NextResponse.json(recorrido, { headers: { "Cache-Control": "public, max-age=86400" } });
}
