/** La guía de Planificá que lleva a /alojamientos. */
export const GUIA_ALOJAMIENTOS = "donde-dormir";

/** Dónde vive cada entidad. Un solo lugar para armar URLs internas. */
export const rutas = {
  lugar: (slug: string) => `/lugares/${slug}`,
  experiencia: (slug: string) => `/experiencias/${slug}`,
  recorrido: (slug: string) => `/recorridos/${slug}`,
  evento: (slug: string) => `/agenda/${slug}`,
  // «Dónde dormir» es la sección de Alojamientos (el registro oficial del Ente), no una guía de texto.
  guia: (slug: string) => (slug === GUIA_ALOJAMIENTOS ? "/alojamientos" : `/planifica/${slug}`),
  categoria: (id: string) => `/que-hacer/${id}`,
};

export function esExterno(url: string): boolean {
  return /^https?:\/\//.test(url);
}
