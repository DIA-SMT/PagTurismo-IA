/**
 * Los parámetros jsonb se escriben `$1::text::jsonb`. Con `$1::jsonb`, el conector de producción vuelve a codificar
 * el texto y la base recibe una cadena en vez de un objeto. PGlite no lo hace, así que en local no se nota: por eso
 * se revisa el código (así fallaba compartir una visita del planificador).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";

const RAIZ = join(import.meta.dirname, "..");

it("ninguna consulta manda un parámetro directo a json o jsonb", () => {
  const malas: string[] = [];
  for (const carpeta of ["app", "lib", "scripts"]) {
    for (const archivo of readdirSync(join(RAIZ, carpeta), { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(archivo)) continue;
      readFileSync(join(RAIZ, carpeta, archivo), "utf8").split("\n").forEach((linea, i) => {
        // Los comentarios pueden nombrar la forma incorrecta.
        if (/\$\d+::jsonb?\b/.test(linea) && !/^\s*(\*|\/\/|\/\*)/.test(linea)) malas.push(`${carpeta}/${archivo}:${i + 1}`);
      });
    }
  }
  assert.deepEqual(malas, []);
});
