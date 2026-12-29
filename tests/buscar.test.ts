/** Catálogo (informe, apartado 13: buscar y filtrar, sin coincidencias, volver con filtros). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { aParametros, filtrarCatalogo, hayFiltros, leerFiltros, normalizar, raiz } from "../lib/buscar.ts";
import type { ItemCatalogo } from "../lib/tipos.ts";

const item = (p: Partial<ItemCatalogo> & Pick<ItemCatalogo, "entidad" | "slug" | "titulo">): ItemCatalogo => ({
  url: `/${p.slug}`, resumen: "", meta: "", categorias: [], etiquetas: [], gratis: false, borrador: false, fueraDeLaCiudad: false, ...p,
});

const items = [
  item({ entidad: "lugar", slug: "casa-historica", titulo: "Museo Casa Histórica de la Independencia", categorias: ["historia"] }),
  item({ entidad: "lugar", slug: "museo-escultorico", titulo: "Museo Escultórico a Cielo Abierto", gratis: true, categorias: ["parques"] }),
  item({ entidad: "recorrido", slug: "primera-vez", titulo: "Primera vez en el centro", resumen: "Pasa por la Casa Histórica", categorias: ["historia"] }),
  item({ entidad: "experiencia", slug: "bus", titulo: "City Tour en Bus Turístico", gratis: true, categorias: ["historia"] }),
];

const params = (q: string) => new URLSearchParams(q);

describe("normalización", () => {
  it("ignora tildes y mayúsculas", () => {
    assert.equal(normalizar("Casa HISTÓRICA"), "casa historica");
  });
});

describe("búsqueda", () => {
  it("prioriza la ficha cuyo título coincide antes que lo que la menciona", () => {
    const r = filtrarCatalogo(items, leerFiltros(params("q=casa historica")));
    assert.deepEqual(r.map((i) => i.slug), ["casa-historica", "primera-vez"]);
  });

  it("un museo gratis", () => {
    const r = filtrarCatalogo(items, leerFiltros(params("q=museo&gratis=1")));
    assert.deepEqual(r.map((i) => i.slug), ["museo-escultorico"]);
  });

  it("sin coincidencias devuelve vacío", () => {
    assert.equal(filtrarCatalogo(items, leerFiltros(params("q=zoologico"))).length, 0);
  });

  it("filtra por tema y tipo", () => {
    const r = filtrarCatalogo(items, leerFiltros(params("categoria=historia&tipo=lugar")));
    assert.deepEqual(r.map((i) => i.slug), ["casa-historica"]);
  });

  it("busca también por el nombre del tema", () => {
    const r = filtrarCatalogo(items, leerFiltros(params("q=parques y aire")), { parques: "Parques y aire libre" });
    assert.deepEqual(r.map((i) => i.slug), ["museo-escultorico"]);
  });
});

describe("plurales, museos y centros culturales", () => {
  const municipal = (slug: string, titulo: string, ...claves: string[]) => item({ entidad: "lugar", slug, titulo, claves, municipal: true });
  const espacios = [
    ...items,
    item({ entidad: "lugar", slug: "museo-iramain", titulo: "Museo Iramain", claves: ["Museos"] }),
    item({ entidad: "lugar", slug: "rouges", titulo: "Centro Cultural Rougés", meta: "Espacio cultural" }),
    municipal("casa-belgraniana", "Casa Belgraniana", "Museos", "Museos municipales"),
    municipal("casa-museo", "Casa Museo de la Ciudad", "Museos", "Museos municipales"),
    municipal("casa-de-la-cultura", "Casa de la Cultura", "Centros culturales"),
    municipal("don-bosco", "Centro Cultural Don Bosco", "Centros culturales"),
  ];
  const buscar = (q: string) => filtrarCatalogo(espacios, { q, categoria: "", tipo: "", gratis: false }).map((i) => i.slug);

  it("quita el plural en español, inglés y portugués", () => {
    assert.deepEqual(["museos", "culturales", "municipales", "parques", "museums", "museus", "buses", "bus", "mes"].map(raiz),
      ["museo", "cultural", "municipal", "parque", "museum", "museu", "bus", "bus", "mes"]);
    assert.ok("centro cultural".includes(raiz("culturais")));
  });

  it("«museos» encuentra lo mismo que «museo», con los municipales primero", () => {
    assert.deepEqual(buscar("museos"), buscar("museo"));
    assert.deepEqual(buscar("Museos").slice(0, 2).sort(), ["casa-belgraniana", "casa-museo"]);
    assert.ok(buscar("museos").includes("museo-iramain") && buscar("museos").includes("casa-historica"));
  });

  it("«museos municipales» trae solo los municipales", () => {
    assert.deepEqual(buscar("museos municipales").sort(), ["casa-belgraniana", "casa-museo"]);
  });

  it("«centros culturales» pone primero los de la Municipalidad", () => {
    assert.deepEqual(buscar("centros culturales").slice(0, 2).sort(), ["casa-de-la-cultura", "don-bosco"]);
    assert.equal(buscar("centros culturales").at(-1), "rouges");
  });
});

describe("filtros en la URL", () => {
  it("ida y vuelta: lo que se escribe en la URL se recupera igual", () => {
    const f = { q: "museo", categoria: "historia", tipo: "lugar" as const, gratis: true };
    assert.deepEqual(leerFiltros(params(aParametros(f).slice(1))), f);
  });

  it("ignora tipos desconocidos y no deja parámetros vacíos", () => {
    assert.equal(leerFiltros(params("tipo=hotel")).tipo, "");
    assert.equal(aParametros({ q: "  ", categoria: "", tipo: "", gratis: false }), "");
    assert.equal(hayFiltros(leerFiltros(params(""))), false);
  });
});
