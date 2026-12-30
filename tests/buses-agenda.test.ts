/** Las salidas del Bus Turístico dentro de la agenda: solas, sin repetir las cargadas a mano y con enlace a reservar. */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";

import { agendaConBus } from "../lib/buses/agenda.ts";
import { filtrarAgenda, type OcurrenciaAgenda } from "../lib/cultura/agenda.ts";
import { aInstante } from "../lib/fechas.ts";

const AHORA = aInstante("2026-12-30T09:00");
const es = { idioma: "es", nombreBus: "Bus Turístico" };

const evento = (o: Partial<OcurrenciaAgenda> & { titulo: string; inicio: string }): OcurrenciaAgenda => ({
  evento: o.titulo, estado: "confirmado", enCurso: false, url: "/agenda/x", rubros: [], gratis: false, destacado: false, fueraDeLaCiudad: false, ...o,
});

const bus = {
  circuitos: [
    { slug: "circuito-historico-cultural", nombre: "Circuito Histórico Cultural", nombreEn: "Historic and Cultural Circuit", modalidad: "bus", resumen: "Museos municipales." },
    { slug: "luces-de-mi-ciudad", nombre: "Luces en mi Ciudad", modalidad: "bus" },
    { slug: "nocturno-recordar", nombre: "Bus Recordar", modalidad: "bus" },
    { slug: "circuito-guiado-a-pie", nombre: "Circuito Guiado a Pie", modalidad: "walking" },
    { slug: "bici", nombre: "Pedaleando el Parque", modalidad: "bike" },
  ],
  salidas: [
    { id: 1, circuito: "circuito-historico-cultural", titulo: "x", fecha: "2027-01-02", hora: "10:00:00", cupo: 60, reservadas: 4, punto: "Plaza Independencia" },
    { id: 2, circuito: "luces-de-mi-ciudad", titulo: "x", fecha: "2027-01-02", hora: "20:00:00", cupo: 40, reservadas: 40 },
    { id: 3, circuito: "nocturno-recordar", titulo: "x", fecha: "2027-01-03", hora: "20:00:00", cupo: 40, reservadas: 0 },
    { id: 4, circuito: "circuito-guiado-a-pie", titulo: "x", fecha: "2027-01-04", hora: "10:00:00", cupo: 20, reservadas: 0 },
    { id: 5, circuito: "bici", titulo: "x", fecha: "2027-01-05", hora: "10:00:00", cupo: 20, reservadas: 0 },
    { id: 6, circuito: null, titulo: "Especial de verano", fecha: "2027-01-06", hora: "10:00:00", cupo: 20, reservadas: 0 },
  ],
};
const salida = (id: number, lista: OcurrenciaAgenda[]) => lista.find((o) => o.evento === `salida-bus-${id}`);

describe("Salidas del Bus Turístico en la agenda", () => {
  it("suma cada salida con su fecha, lugar, cupo y el enlace para reservarla", () => {
    const o = salida(1, agendaConBus([], bus, es))!;
    assert.equal(o.titulo, "Bus Turístico: Circuito Histórico Cultural");
    assert.equal(o.inicio, "2027-01-02T10:00");
    assert.equal(o.lugar, "Plaza Independencia");
    assert.equal(o.url, "/bus-turistico?salida=1");
    assert.deepEqual(o.reserva, { libres: 56 });
    assert.equal(o.gratis, true);
  });

  it("una salida completa se muestra, pero no lleva a reservarla", () => {
    const o = salida(2, agendaConBus([], bus, es))!;
    assert.deepEqual(o.reserva, { libres: 0 });
    assert.equal(o.url, "/bus-turistico");
  });

  it("nombra bien los recorridos: sin repetir «Bus», a pie, en bici y sin circuito", () => {
    const lista = agendaConBus([], bus, es);
    assert.equal(salida(3, lista)!.titulo, "Bus Turístico: Recordar");
    assert.equal(salida(4, lista)!.titulo, "Circuito Guiado a Pie");
    assert.equal(salida(5, lista)!.titulo, "Pedaleando el Parque");
    assert.equal(salida(6, lista)!.titulo, "Bus Turístico: Especial de verano");
  });

  it("en inglés usa el nombre en inglés del circuito y, si falta, el español", () => {
    const lista = agendaConBus([], bus, { idioma: "en", nombreBus: "Tourist Bus" });
    assert.equal(salida(1, lista)!.titulo, "Tourist Bus: Historic and Cultural Circuit");
    assert.equal(salida(2, lista)!.titulo, "Tourist Bus: Luces en mi Ciudad");
  });

  it("no repite una salida que ya está cargada a mano, aunque el título no sea igual", () => {
    const aMano = evento({ titulo: "Bus Turístico Nocturno: Las Luces de mi Ciudad", inicio: "2027-01-02T20:00" });
    const lista = agendaConBus([aMano], bus, es);
    assert.equal(salida(2, lista), undefined);
    assert.ok(lista.includes(aMano));
    assert.equal(lista.length, bus.salidas.length);
  });

  it("no esconde una salida por otro evento a la misma hora ni por el mismo recorrido otro día", () => {
    const lista = agendaConBus([
      evento({ titulo: "Concierto histórico en la plaza", inicio: "2027-01-02T10:00" }),
      evento({ titulo: "Bus Turístico – Circuito Histórico Cultural", inicio: "2027-01-09T10:00" }),
      evento({ titulo: "Bus Turístico – Ruta de la Empanada", inicio: "2027-01-02T10:00" }),
    ], bus, es);
    assert.ok(salida(1, lista));
  });

  it("se encuentra por categoría, dirección, gratis y búsqueda", () => {
    const lista = agendaConBus([evento({ titulo: "Recital", inicio: "2027-01-02T21:00", rubros: ["musica"] })], bus, es);
    const f = { cuando: "proximos" as const, fecha: "", q: "", rubro: "", lugar: "", area: "", gratis: false };
    assert.equal(filtrarAgenda(lista, { ...f, rubro: "turismo" }, AHORA).length, 6);
    assert.equal(filtrarAgenda(lista, { ...f, area: "turismo", gratis: true }, AHORA).length, 6);
    assert.equal(filtrarAgenda(lista, { ...f, q: "bus histórico" }, AHORA).length, 1);
    assert.equal(filtrarAgenda(lista, { ...f, cuando: "fecha", fecha: "2027-01-02" }, AHORA).length, 3);
  });

  it("sin datos del bus la agenda queda igual", () => {
    const eventos = [evento({ titulo: "Recital", inicio: "2027-01-02T21:00" })];
    assert.equal(agendaConBus(eventos, null, es), eventos);
    assert.equal(agendaConBus(eventos, { circuitos: [], salidas: [] }, es), eventos);
  });

  it("todas las fotos que usa existen", () => {
    const slugs = ["luces-de-mi-ciudad", "nocturno-recordar", "ruta-milanga", "ruta-empanada", "religioso", "acento-frances", "museo-cielo-abierto", "otro"];
    const lista = agendaConBus([], {
      circuitos: [...slugs.map((slug) => ({ slug, nombre: slug, modalidad: "bus" })), { slug: "pie", nombre: "pie", modalidad: "walking" }],
      salidas: [...slugs, "pie"].map((circuito, id) => ({ id: id + 1, circuito, titulo: circuito, fecha: "2027-01-02", hora: "10:00", cupo: 1, reservadas: 0 })),
    }, es);
    assert.equal(lista.length, 9);
    for (const o of lista) assert.ok(existsSync(`public${o.imagen!.src}`), o.imagen!.src);
  });
});
