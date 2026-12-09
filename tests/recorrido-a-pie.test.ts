import assert from "node:assert/strict";
import { test } from "node:test";

import {
  distanciaTexto, duracionTexto, leerOsrm, leerPuntos, MAX_PARADAS, paradasDelDia, textoDePuntos, urlOsrm,
} from "../lib/recorrido-a-pie.ts";

const PLAZA = { lat: -26.829724, lng: -65.204329 };
const CASA_HISTORICA = { lat: -26.833135, lng: -65.203842 };
const PARQUE = { lat: -26.826168, lng: -65.190323 };

test("las paradas del día: en orden, sin las actividades sin ubicación y juntando las seguidas del mismo lugar", () => {
  const paradas = paradasDelDia([
    { titulo: "Plaza", coordenadas: PLAZA },
    { titulo: "Almuerzo sin ubicación" },
    { titulo: "Casa Histórica", coordenadas: CASA_HISTORICA },
    { titulo: "Visita guiada en la Casa", coordenadas: { lat: CASA_HISTORICA.lat + 0.0001, lng: CASA_HISTORICA.lng } },
    { titulo: "Parque", coordenadas: PARQUE },
  ]);
  assert.deepEqual(paradas.map((p) => [p.numero, p.titulos, p.actividades]), [
    [1, ["Plaza"], [0]],
    [2, ["Casa Histórica", "Visita guiada en la Casa"], [2, 3]],
    [3, ["Parque"], [4]],
  ]);
});

test("lo que queda fuera de la ciudad (una escapada) no es parada", () => {
  const paradas = paradasDelDia([{ titulo: "Plaza", coordenadas: PLAZA }, { titulo: "Tafí del Valle", coordenadas: { lat: -26.85, lng: -65.71 } }]);
  assert.equal(paradas.length, 1);
});

test("las coordenadas del pedido: entre 2 y el máximo, todas en Tucumán, y de ida y vuelta iguales", () => {
  const texto = textoDePuntos([PLAZA, PARQUE]);
  assert.equal(texto, "-26.82972,-65.20433;-26.82617,-65.19032");
  assert.deepEqual(leerPuntos(texto), [{ lat: -26.82972, lng: -65.20433 }, { lat: -26.82617, lng: -65.19032 }]);
  assert.equal(leerPuntos("-26.83,-65.2"), null, "una sola parada");
  assert.equal(leerPuntos("-34.6,-58.4;-26.83,-65.2"), null, "Buenos Aires no");
  assert.equal(leerPuntos("-26.83,-65.2;abc"), null);
  assert.equal(leerPuntos(Array(MAX_PARADAS + 1).fill("-26.83,-65.2").join(";")), null);
  assert.equal(leerPuntos(null), null);
});

test("el pedido a OSRM va en lng,lat y pide la geometría completa", () => {
  const u = new URL(urlOsrm("https://ruteo.test/route/v1/foot/", [PLAZA, PARQUE]));
  assert.equal(u.pathname, "/route/v1/foot/-65.20433,-26.82972;-65.19032,-26.82617");
  assert.equal(u.searchParams.get("geometries"), "geojson");
  assert.equal(u.searchParams.get("overview"), "full");
});

test("la respuesta de OSRM: el trazado en lat,lng y un tramo por cada par de paradas", () => {
  const json = {
    code: "Ok",
    routes: [{ geometry: { coordinates: [[-65.2043312, -26.8297281], [-65.20366, -26.830706], [-65.190323, -26.826168]] }, legs: [{ distance: 434.1, duration: 349.4 }, { distance: 2098.7, duration: 10 }] }],
  };
  assert.deepEqual(leerOsrm(json, 3), {
    trazado: [[-26.82973, -65.20433], [-26.83071, -65.20366], [-26.82617, -65.19032]],
    tramos: [{ metros: 434, minutos: 6 }, { metros: 2099, minutos: 1 }],
  });
  assert.equal(leerOsrm(json, 2), null, "los tramos no coinciden con las paradas");
  assert.equal(leerOsrm({ code: "NoRoute" }, 3), null);
  assert.equal(leerOsrm({ code: "Ok", routes: [{ geometry: { coordinates: [["x", 1], [2, 3]] }, legs: [{}, {}] }] }, 3), null);
  assert.equal(leerOsrm(null, 2), null);
});

test("distancias y tiempos para leer", () => {
  assert.equal(distanciaTexto(12, "es-AR"), "50 m");
  assert.equal(distanciaTexto(434, "es-AR"), "450 m");
  assert.equal(distanciaTexto(2140, "es-AR"), "2,1 km");
  assert.equal(distanciaTexto(2140, "en-US"), "2.1 km");
  assert.equal(duracionTexto(9), "9 min");
  assert.equal(duracionTexto(65), "1 h 05 min");
});
