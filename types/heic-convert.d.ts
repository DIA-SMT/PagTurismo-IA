// heic-convert no trae tipos. Solo lo que usa lib/buses/photo-heic.ts.
declare module "heic-convert" {
  function convertir(opciones: { buffer: Buffer | ArrayBufferLike; format: "JPEG" | "PNG"; quality?: number }): Promise<ArrayBuffer>;
  export default convertir;
}
