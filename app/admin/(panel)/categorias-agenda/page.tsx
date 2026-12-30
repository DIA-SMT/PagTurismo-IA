import type { Metadata } from "next";

import { FormularioFicha } from "@/components/admin/FormularioFicha";
import { Banda, fechaCorta } from "@/components/admin/Piezas";
import { fichaDe, opcionesDeFormulario, todasLasFichas } from "@/lib/admin/datos";
import { requerirPermiso } from "@/lib/admin/sesion";
import { tiposDeEvento } from "@/lib/cultura/tipos-evento";

export const metadata: Metadata = { title: "Tipos y categorías de la agenda" };

/** Los tipos de evento (feria, taller…) y las categorías de la agenda (música, teatro…). Módulo cultura. */
export default async function CategoriasAgenda() {
  const admin = await requerirPermiso("cultura", "configurar");
  const [ficha, filas] = await Promise.all([fichaDe(admin, "configuracion", "categorias-agenda"), todasLasFichas(admin)]);
  return (
    <>
      <Banda
        titulo="Tipos y categorías de la agenda"
        migas={[{ href: "/admin/eventos", texto: "Agenda cultural" }]}
        bajada="El tipo se lee arriba del título de cada evento; las categorías filtran la agenda. Lo que todavía usa algún evento no se puede quitar."
      />
      <FormularioFicha
        esquemaId="categorias-agenda"
        modo="configuracion"
        inicial={{ ...ficha?.datos, tipos: tiposDeEvento(ficha?.datos) }}
        opciones={opcionesDeFormulario(filas)}
        rutaPublica="/agenda"
        ultimoCambio={ficha ? `Último cambio: ${fechaCorta(ficha.actualizado_at)}, por ${ficha.actualizado_por_nombre ?? "la carga inicial"}.` : undefined}
      />
    </>
  );
}
