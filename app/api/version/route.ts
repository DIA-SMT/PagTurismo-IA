import { NextResponse } from "next/server";

/**
 * GET /api/version — el identificador del despliegue que está corriendo (deploy/desplegar.sh → next.config.ts).
 * El panel lo compara con el suyo para avisar que hay una versión nueva antes de que alguien intente guardar.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ version: process.env.NEXT_PUBLIC_VERSION_PANEL ?? "" }, { headers: { "Cache-Control": "no-store" } });
}
