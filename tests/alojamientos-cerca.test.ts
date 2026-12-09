/** «Dónde alojarte» en el planificador: los alojamientos más cerca de lo que se va a recorrer. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { alojamientosCerca, distanciaMetros, type Alojamiento } from "../lib/turismo/alojamientos.ts";

const aloj = (id: string, lat?: number, lng?: number): Alojamiento =>
  ({ id, nombre: `Hotel ${id}`, tipo: "hotel", estrellas: 3, servicios: [], coordenadas: lat === undefined ? undefined : { lat, lng: lng! } });

const PLAZA = { lat: -26.8306, lng: -65.2038 };

describe("Alojamientos cerca de la visita", () => {
  it("mide distancias razonables", () => {
    const una = distanciaMetros(PLAZA, { lat: -26.8216, lng: -65.2038 });
    assert.ok(una > 990 && una < 1010, String(una));
  });

  it("ordena por cercanía al centro de las actividades, sin los que no tienen ubicación", () => {
    const lista = [aloj("lejos", -26.80, -65.25), aloj("sin-mapa"), aloj("cerca", -26.8310, -65.2040), aloj("medio", -26.8250, -65.2000)];
    const r = alojamientosCerca([PLAZA, { lat: -26.8300, lng: -65.2030 }], lista, 2);
    assert.deepEqual(r.map((a) => a.id), ["cerca", "medio"]);
    assert.equal(r[0].metros % 50, 0, "redondeado a 50 m");
  });

  it("una escapada lejos no corre el centro; sin actividades con lugar, ninguno", () => {
    const lista = [aloj("centro", -26.8310, -65.2040), aloj("cerro", -26.79, -65.35)];
    const r = alojamientosCerca([PLAZA, { lat: -26.8300, lng: -65.2030 }, { lat: -26.79, lng: -65.36 }], lista, 1);
    assert.equal(r[0].id, "centro");
    assert.deepEqual(alojamientosCerca([], lista), []);
  });
});
