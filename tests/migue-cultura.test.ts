/** Lo que Migue suma del portal de Turismo y Cultura: programas, alojamientos y los filtros de sus botones. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PAGINAS_GENERALES, fichaDeAlojamientos, fichasDeProgramas, filtrosParaMigue } from "../lib/migue.ts";

describe("Migue en el portal de Turismo y Cultura", () => {
  it("conoce las páginas de cultura", () => {
    const urls = PAGINAS_GENERALES.map((p) => p.url);
    for (const u of ["/centros-culturales", "/museos", "/programas", "/mapa", "/bus-educativo"]) assert.ok(urls.includes(u), u);
  });

  it("los programas van a /programas con su descripción", () => {
    const [f] = fichasDeProgramas([{ nombre: "Cultura Joven", bajada: "Las  juventudes\ncomo protagonistas.", detalle: "Objetivo." }]);
    assert.equal(f.url, "/programas");
    assert.equal(f.titulo, "Cultura Joven");
    assert.equal(f.texto, "Las juventudes como protagonistas.\nObjetivo.");
  });

  it("los alojamientos, sin correos ni redes, y sin recomendar uno sobre otro", () => {
    const f = fichaDeAlojamientos(
      [
        { nombre: "Hotel Uno", tipo: "hotel", estrellas: 3, direccion: "24 de Septiembre 100", telefono: "+54 381 400-0000", email: "x@y.com" } as never,
        { nombre: "Hostel Dos", tipo: "hostel", estrellas: 0 },
      ],
      "Registro del Ente Tucumán Turismo",
    );
    assert.equal(f.url, "/alojamientos");
    assert.match(f.texto, /Hotel Uno — hotel 3 estrellas — 24 de Septiembre 100 — tel\. \+54 381 400-0000/);
    assert.match(f.texto, /Hostel Dos — hostel$/m);
    assert.doesNotMatch(f.texto, /x@y\.com/);
    assert.match(f.texto, /no recomienda uno sobre otro/);
  });

  it("los filtros llevan solo ids y nombres", () => {
    const f = filtrosParaMigue({
      categoriasAgenda: [{ id: "musica", titulo: " Música ", tono: 1 } as never, { id: "", titulo: "Sin id" }],
      centros: [{ slug: "centro-norte", nombre: "Centro  Norte", direccion: "x" } as never],
      disciplinas: [{ id: "danza", nombre: "Danza" }],
      educativo: { online: false, circuitos: [], turnos: [{ id: "manana", nombre: "Mañana" }] },
      temasPlanifica: [{ id: "naturaleza", titulo: " Naturaleza ", imagen: "x" } as never],
    });
    assert.deepEqual(f, {
      agenda: { categorias: [{ id: "musica", titulo: "Música" }] },
      talleres: { centros: [{ slug: "centro-norte", nombre: "Centro Norte" }], disciplinas: [{ id: "danza", nombre: "Danza" }] },
      educativo: { online: false, circuitos: [], turnos: [{ id: "manana", nombre: "Mañana" }] },
      planifica: {
        temas: [{ id: "naturaleza", titulo: "Naturaleza" }],
        extras: [{ id: "agenda", titulo: "Eventos de la agenda en esos días" }, { id: "bus", titulo: "Bus Turístico" }],
        companias: ["solo", "pareja", "familia", "amigos", "mayores"],
        ritmos: ["tranquilo", "normal", "intenso"],
        maxDias: 7,
        maxGustos: 500,
      },
    });
  });
});
