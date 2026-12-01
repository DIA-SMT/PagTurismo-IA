import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

import { redireccionesHeredadas } from "./lib/redirecciones";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null;

/**
 * Identificador de este despliegue (lo escribe deploy/desplegar.sh en .deployment-id). Next.js lo usa contra el
 * «version skew»: una página abierta antes de actualizar se recarga sola al navegar, en vez de fallar al guardar.
 * El panel lo compara con el del servidor para avisar que hay una versión nueva. En desarrollo no hay.
 */
const DESPLIEGUE = (() => {
  try {
    return fs.readFileSync(path.join(process.cwd(), ".deployment-id"), "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
})();

const nextConfig: NextConfig = {
  deploymentId: DESPLIEGUE,
  env: { NEXT_PUBLIC_VERSION_PANEL: DESPLIEGUE ?? "" },
  // Permite levantar una segunda copia (por ejemplo, en modo local para pruebas) sin pisar la
  // carpeta de compilación de la que ya está corriendo.
  distDir: process.env.DIRECTORIO_NEXT || ".next",
  // PGlite (base local) carga un .wasm desde node_modules.
  serverExternalPackages: ["@electric-sql/pglite", "@electric-sql/pglite-socket"],
  // Sin Supabase (modo local, o una vista previa sin DATABASE_URL) la base se arma con las
  // migraciones y el contenido inicial: tienen que viajar con las funciones.
  outputFileTracingIncludes: {
    "/**": ["./supabase/migrations/*.sql", "./supabase/local/*.sql", "./supabase/semilla/**/*.json", "./lib/buses/sql/**/*.sql", "./datos/cultura/*.json"],
  },
  experimental: {
    // Fotos que sube el equipo desde el panel: el navegador las achica antes (components/admin/proteccion.ts);
    // esto es el margen. En la VPS, nginx acepta hasta 20 MB.
    serverActions: { bodySizeLimit: "10mb" },
  },
  images: {
    // 90 para las panorámicas del hero, que se ven a pantalla completa;
    // el resto usa el 75 por defecto.
    qualities: [75, 90],
    // Fotos subidas desde el panel: en producción viven en Supabase Storage.
    remotePatterns: supabase
      ? [{ protocol: "https", hostname: supabase.hostname, pathname: "/storage/v1/object/public/**" }]
      : [],
  },

  // Rutas de los sitios que se integraron (Agenda Cultural, Bus Turístico): 308 para no romper
  // enlaces compartidos, buscadores ni QR impresos. La tabla está en lib/redirecciones.ts.
  async redirects() {
    const espacios = ["espacios-culturales.json", "espacios-al-aire-libre.json"].flatMap((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(process.cwd(), "datos", "cultura", f), "utf8")).espacios as { slug: string }[];
      } catch {
        return [];
      }
    });
    return redireccionesHeredadas(espacios.map((e) => e.slug));
  },

  async headers() {
    return [
      { source: "/admin", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/admin/:ruta*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};

export default nextConfig;
