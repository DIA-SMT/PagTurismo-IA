import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FormularioFicha } from "@/components/admin/FormularioFicha";
import { Banda } from "@/components/admin/Piezas";
import { opcionesDeFormulario, todasLasFichas } from "@/lib/admin/datos";
import { esquemaDe } from "@/lib/admin/esquemas";
import { exigirContenido, requerirAdmin } from "@/lib/admin/sesion";
import { puedeContenido } from "@/lib/permisos";

export async function generateMetadata({ params }: PageProps<"/admin/[coleccion]/nueva">): Promise<Metadata> {
  return { title: esquemaDe((await params).coleccion)?.nuevo ?? "Nueva ficha" };
}

/** Valores con los que arranca una ficha nueva. */
const INICIALES: Record<string, Record<string, unknown>> = {
  lugares: { costo: { modalidad: "consultar" }, horario: { confirmado: false } },
  experiencias: { modalidad: "a-pie", costo: { modalidad: "consultar" }, accion: { tipo: "consultar" } },
  eventos: { clase: "espectaculo", costo: { modalidad: "consultar" }, ocurrencias: [{ estado: "confirmado" }] },
  recorridos: { tipo: "circuito", modalidad: "a-pie", paradas: [{}] },
  planifica: { icono: "info", secciones: [{}] },
  destacados: { destino: { coleccion: "experiencias" }, orden: 10 },
  sabores: { tono: 0, orden: 10 },
  escapadas: { tono: 0, orden: 10 },
};

export default async function NuevaFicha({ params }: PageProps<"/admin/[coleccion]/nueva">) {
  const admin = await requerirAdmin();
  const esquema = esquemaDe((await params).coleccion);
  if (!esquema) notFound();
  exigirContenido(admin, esquema.id, "", "editar");
  const filas = await todasLasFichas(admin);
  // Quien puede publicar arranca con «Publicado»: al guardar ya se ve en el sitio. Si todavía no está lista, se
  // elige «Borrador» en el costado. Quien no puede publicar guarda borradores, como siempre.
  const publica = puedeContenido(admin, esquema.id, "", "publicar");

  return (
    <>
      <Banda
        titulo={esquema.nuevo}
        migas={[{ href: `/admin/${esquema.id}`, texto: esquema.titulo }]}
        bajada={publica
          ? "Al guardar se publica en el sitio. Si todavía no está lista, elegí «Borrador» en el costado. Cargá solo datos confirmados."
          : "Se guarda como borrador: la publica un administrador del módulo. Cargá solo datos confirmados."}
      />
      <FormularioFicha
        esquemaId={esquema.id}
        modo="ficha"
        permisos={{ editar: true, publicar: publica }}
        estado={publica ? "publicado" : "borrador"}
        inicial={INICIALES[esquema.id] ?? {}}
        opciones={opcionesDeFormulario(filas, admin)}
      />
    </>
  );
}
