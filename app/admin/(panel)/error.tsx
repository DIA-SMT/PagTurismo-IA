"use client";

import Link from "next/link";

import { Icono } from "@/components/Iconos";

/**
 * Error dentro del panel (en vez de la pantalla en inglés de Next.js). Lo más común es que el panel se haya
 * actualizado mientras la página estaba abierta: al recargar se arregla, y lo escrito en una ficha se recupera
 * porque queda guardado en el navegador (components/admin/proteccion.ts).
 */
export default function ErrorDelPanel() {
  return (
    <section className="adm-tarjeta adm-error" role="alert" aria-labelledby="error-panel-titulo">
      <span className="adm-error__icono" aria-hidden="true"><Icono nombre="alerta" tamano={28} /></span>
      <h1 id="error-panel-titulo">No se pudo completar</h1>
      <p>
        Lo más probable es que el panel se haya actualizado mientras tenías la página abierta, o que se haya cortado
        la conexión. Recargá la página: si estabas cargando una ficha, lo que escribiste se recupera.
      </p>
      <div className="adm-error__acciones">
        <button type="button" className="adm-boton" onClick={() => window.location.reload()}>
          <Icono nombre="refrescar" tamano={18} /> Recargar la página
        </button>
        <Link className="adm-boton adm-boton--secundario" href="/admin">Ir al tablero</Link>
      </div>
    </section>
  );
}
