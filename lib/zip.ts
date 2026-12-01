/**
 * Un .zip sin compresión («store»): para bajar varias fotos juntas. Las JPG ya vienen comprimidas, así que
 * comprimir de nuevo no achica nada y solo gasta tiempo. Usa zlib.crc32 (Node 22.2 o más nuevo).
 */
import { crc32 } from "node:zlib";

export type ArchivoZip = { nombre: string; datos: Uint8Array };

export function zipSinComprimir(archivos: ArchivoZip[], fecha = new Date()): Buffer {
  const hora = (fecha.getHours() << 11) | (fecha.getMinutes() << 5) | Math.floor(fecha.getSeconds() / 2);
  const dia = ((fecha.getFullYear() - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate();
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let desplazamiento = 0;

  for (const a of archivos) {
    const nombre = Buffer.from(a.nombre, "utf8");
    const datos = Buffer.from(a.datos);
    const crc = crc32(datos) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versión necesaria
    local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    local.writeUInt16LE(0, 8); // sin compresión
    local.writeUInt16LE(hora, 10);
    local.writeUInt16LE(dia, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(datos.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    locales.push(local, nombre, datos);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(hora, 12);
    central.writeUInt16LE(dia, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(datos.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt32LE(desplazamiento, 42);
    centrales.push(central, nombre);

    desplazamiento += local.length + nombre.length + datos.length;
  }

  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, directorio, fin]);
}

/** Nombres únicos dentro del .zip: «foto.jpg», «foto (2).jpg»… */
export function nombresUnicos(nombres: string[]): string[] {
  const vistos = new Map<string, number>();
  return nombres.map((n) => {
    const limpio = n.replace(/[\\/:*?"<>|]+/g, "-").trim() || "foto.jpg";
    const veces = (vistos.get(limpio.toLowerCase()) ?? 0) + 1;
    vistos.set(limpio.toLowerCase(), veces);
    return veces === 1 ? limpio : limpio.replace(/(\.[^.]+)?$/, (ext) => ` (${veces})${ext}`);
  });
}
