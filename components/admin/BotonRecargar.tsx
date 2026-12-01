"use client";

import { Icono } from "@/components/Iconos";

/** Recarga la página (lo escrito en una ficha queda guardado en el navegador y se recupera al volver). */
export function BotonRecargar({ texto = "Recargar la página" }: { texto?: string }) {
  return (
    <button type="button" className="adm-boton adm-boton--secundario adm-boton--chico" onClick={() => window.location.reload()}>
      <Icono nombre="refrescar" tamano={16} /> {texto}
    </button>
  );
}
