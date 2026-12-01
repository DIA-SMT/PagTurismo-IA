/** El .zip de las fotos (sin compresión) y la detección de HEIC. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { crc32 } from "node:zlib";

import { esHeic, nombreJpg } from "../lib/buses/photo-heic.ts";
import { nombresUnicos, zipSinComprimir } from "../lib/zip.ts";

describe("zip de fotos", () => {
  it("arma un .zip válido: cabeceras, CRC y directorio central", () => {
    const a = Buffer.from("primera foto");
    const b = Buffer.from("segunda foto, un poco más larga");
    const zip = zipSinComprimir([{ nombre: "uno.jpg", datos: a }, { nombre: "dós.jpg", datos: b }]);
    assert.equal(zip.readUInt32LE(0), 0x04034b50, "empieza con una cabecera local");
    assert.equal(zip.readUInt32LE(14), crc32(a) >>> 0, "CRC del primer archivo");
    const fin = zip.length - 22;
    assert.equal(zip.readUInt32LE(fin), 0x06054b50, "termina con el fin del directorio");
    assert.equal(zip.readUInt16LE(fin + 10), 2, "dos archivos");
    const desdeDirectorio = zip.readUInt32LE(fin + 16);
    assert.equal(zip.readUInt32LE(desdeDirectorio), 0x02014b50, "el directorio central está donde dice");
    // El segundo archivo empieza justo después del primero.
    const segundo = 30 + "uno.jpg".length + a.length;
    assert.equal(zip.readUInt32LE(segundo), 0x04034b50);
    assert.equal(zip.subarray(segundo + 30, segundo + 30 + Buffer.byteLength("dós.jpg")).toString(), "dós.jpg");
  });

  it("no repite nombres dentro del .zip", () => {
    assert.deepEqual(nombresUnicos(["foto.jpg", "Foto.jpg", "foto.jpg", "a/b.jpg"]), ["foto.jpg", "Foto (2).jpg", "foto (3).jpg", "a-b.jpg"]);
  });

  it("reconoce las HEIC por nombre o tipo y les pone .jpg", () => {
    assert.ok(esHeic("IMG_1234.HEIC"));
    assert.ok(esHeic("x", "image/heif"));
    assert.ok(!esHeic("foto.jpg", "image/jpeg"));
    assert.equal(nombreJpg("IMG_1234.heic"), "IMG_1234.jpg");
  });
});
