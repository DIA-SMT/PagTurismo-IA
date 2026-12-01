"use client";

import { useEffect, useState } from "react";

import { Icono } from "@/components/Iconos";

const MIA = process.env.NEXT_PUBLIC_VERSION_PANEL ?? "";
const CADA = 2 * 60 * 1000;

/**
 * Avisa cuando se publicó una versión nueva del panel mientras esta página estaba abierta: guardar desde una
 * página vieja falla, así que conviene recargar antes. Lo que se está escribiendo en una ficha queda guardado en
 * el navegador y se recupera al recargar. Sin identificador de despliegue (en desarrollo) no hace nada.
 */
export function AvisoVersion() {
  const [nueva, setNueva] = useState(false);

  useEffect(() => {
    if (!MIA) return;
    let activo = true;
    const revisar = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { version } = (await r.json()) as { version?: string };
        if (activo && version && version !== MIA) setNueva(true);
      } catch { /* sin conexión: se vuelve a probar más tarde */ }
    };
    const reloj = setInterval(revisar, CADA);
    const alVolver = () => { if (!document.hidden) revisar(); };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      activo = false;
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, []);

  if (!nueva) return null;
  return (
    <div className="adm-version" role="status">
      <Icono nombre="refrescar" tamano={18} />
      <span>Se publicó una versión nueva del panel. Recargá la página antes de guardar: lo que estás escribiendo no se pierde.</span>
      <button type="button" className="adm-boton adm-boton--chico" onClick={() => window.location.reload()}>Recargar</button>
    </div>
  );
}
