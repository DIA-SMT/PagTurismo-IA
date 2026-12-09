/** Eventos con solo el nombre de la sede: se vinculan a la ficha del lugar de ese nombre (lib/cultura/sedes.ts). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buscadorDeSedes, nombreDeSede, vincularSedes } from "../lib/cultura/sedes.ts";

// Fichas y sedes reales de producción.
const buscar = buscadorDeSedes([
  { slug: "parque-9-de-julio", titulos: ["Parque 9 de Julio"] },
  { slug: "plaza-san-martin", titulos: ["Plaza San Martín", "San Martín Square"] },
  { slug: "plaza-los-platanos", titulos: ["Plaza Los Plátanos"] },
  { slug: "cementerio-del-oeste", titulos: ["Cementerio del Oeste"] },
  { slug: "casa-museo-de-la-ciudad", titulos: ["Casa Museo de la Ciudad"] },
  { slug: "teatro-mercedes-sosa", titulos: ["Teatro Mercedes Sosa"] },
  { slug: "leno", titulos: ["Leno"] },
  { slug: "plaza-urquiza", titulos: ["Plaza Urquiza"] },
]);

describe("La sede de un evento y la ficha del lugar", () => {
  it("el mismo nombre, sin importar tildes, mayúsculas ni comillas", () => {
    assert.equal(buscar("Plaza Los Platanos"), "plaza-los-platanos");
    assert.equal(buscar("CEMENTERIO DEL OESTE"), "cementerio-del-oeste");
    assert.equal(buscar("“Plaza San Martin”"), "plaza-san-martin");
    assert.equal(nombreDeSede("Campus Ambiental “Doctora Yolanda Ortiz”"), " campus ambiental doctora yolanda ortiz ");
  });

  it("un sector de un lugar con nombre largo es ese lugar", () => {
    assert.equal(buscar("Lago San Miguel - Parque 9 de Julio"), "parque-9-de-julio");
    assert.equal(buscar("Pista de Ciclismo, Parque 9 de Julio"), "parque-9-de-julio");
    assert.equal(buscar("El Rosedal - Parque 9 de Julio"), "parque-9-de-julio");
  });

  it("no confunde lugares parecidos ni usa nombres cortos sueltos", () => {
    assert.equal(buscar("Plaza del Barrio San Martín"), undefined);
    assert.equal(buscar("Plaza Barrio San Martín"), undefined);
    assert.equal(buscar("Casa de la Ciudad"), undefined);
    assert.equal(buscar("Centro Cultural Mercedes Sosa"), undefined);
    assert.equal(buscar("Peatonal frente a Leno"), undefined);
    assert.equal(buscar("Esquina de Plaza Urquiza"), undefined);
    assert.equal(buscar(""), undefined);
    assert.equal(buscar(undefined), undefined);
  });

  it("solo completa los eventos sin ficha: lo que eligió el equipo no se toca", () => {
    const eventos = [
      { slug: "a", sede: "Cementerio del Oeste" },
      { slug: "b", sede: "Cementerio del Oeste", lugar: "otro-lugar" },
      { slug: "c", sede: "Lugar a confirmar" },
      { slug: "d" },
    ];
    assert.deepEqual(vincularSedes(eventos, buscar).map((e) => e.lugar), ["cementerio-del-oeste", "otro-lugar", undefined, undefined]);
    assert.equal(eventos[0].lugar, undefined, "no cambia el evento original");
  });
});
