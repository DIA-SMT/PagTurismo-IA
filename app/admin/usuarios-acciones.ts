"use server";

import { revalidatePath } from "next/cache";

import { mensajeDeErrorDb, type EstadoAccion } from "@/lib/admin/acciones";
import { comoAdmin, requerirAdmin } from "@/lib/admin/sesion";
import { esHashScrypt, verificarScrypt } from "@/lib/auth/scrypt";
import { conBase, consultar } from "@/lib/db";
import { usaSupabase } from "@/lib/entorno";
import { esModulo, esRol, esSuperadmin, type Modulo } from "@/lib/permisos";

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function leerPermisos(form: FormData) {
  const rol = String(form.get("rol") ?? "");
  const modulos = form.getAll("modulos").map(String).filter(esModulo) as Modulo[];
  return { rol: esRol(rol) ? rol : null, modulos: [...new Set(modulos)] };
}

/** Alta de una cuenta del equipo. Solo un superadmin (la política de la base lo vuelve a exigir). */
export async function crearCuenta(_previo: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const admin = await requerirAdmin();
  if (!esSuperadmin(admin)) return { error: "Solo un superadministrador crea cuentas." };

  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const nombre = String(form.get("nombre") ?? "").trim();
  const clave = String(form.get("clave") ?? "");
  const { rol, modulos } = leerPermisos(form);
  const errores: Record<string, string> = {};
  if (!CORREO.test(email)) errores.email = "Escribí un correo válido.";
  if (nombre.length < 2 || nombre.length > 80) errores.nombre = "Escribí el nombre (2 a 80 caracteres).";
  if (clave.length < 6) errores.clave = "La contraseña inicial tiene que tener al menos 6 caracteres.";
  if (!rol) errores.rol = "Elegí un rol.";
  if (rol && rol !== "superadmin" && !modulos.length) errores.modulos = "Elegí al menos un módulo.";
  if (Object.keys(errores).length) return { error: "Revisá los campos marcados.", errores, valores: { email, nombre } };

  try {
    // El usuario de ingreso lo crea el servidor; la fila del equipo pasa por RLS como superadmin.
    const uid = await conBase({ rol: "servicio" }, async (q) => {
      const existe = await q("select 1 from auth.users where lower(email) = $1", [email]);
      if (existe.length) throw Object.assign(new Error("existe"), { code: "23505" });
      const [u] = await q<{ id: string }>(
        "insert into auth.users (email, email_confirmed_at, encrypted_password) values ($1, now(), extensions.crypt($2, extensions.gen_salt('bf', 10))) returning id",
        [email, clave],
      );
      return u.id;
    });
    try {
      await conBase(comoAdmin(admin), (q) =>
        q("insert into public.admins (user_id, nombre, rol, modulos) values ($1, $2, $3, $4)", [uid, nombre, rol, rol === "superadmin" ? [] : modulos]));
    } catch (e) {
      // Sin fila del equipo, el usuario de ingreso no sirve: se quita para no dejarlo suelto.
      await conBase({ rol: "servicio" }, (q) => q("delete from auth.users where id = $1", [uid]));
      throw e;
    }
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "Ya hay una cuenta con ese correo.", errores: { email: "Ya existe." }, valores: { email, nombre } };
    return { error: mensajeDeErrorDb(e), valores: { email, nombre } };
  }
  revalidatePath("/admin/usuarios");
  return { ok: true, mensaje: `Cuenta creada: ${email}. Pasale la contraseña inicial por un canal seguro.` };
}

/** Cambia rol, módulos o si la cuenta está activa. */
export async function cambiarPermisos(_previo: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const admin = await requerirAdmin();
  if (!esSuperadmin(admin)) return { error: "Solo un superadministrador cambia permisos." };
  const uid = String(form.get("uid") ?? "");
  const { rol, modulos } = leerPermisos(form);
  const activo = form.get("activo") === "si";
  if (!rol) return { error: "Elegí un rol." };
  if (rol !== "superadmin" && !modulos.length && activo) return { error: "Elegí al menos un módulo, o desactivá la cuenta." };
  try {
    const r = await conBase(comoAdmin(admin), (q) =>
      q("update public.admins set rol = $2, modulos = $3, activo = $4 where user_id = $1 returning 1", [uid, rol, rol === "superadmin" ? [] : modulos, activo]));
    if (!r.length) return { error: "No se encontró la cuenta." };
  } catch (e) {
    const m = (e as { message?: string }).message ?? "";
    if (/superadministrador/.test(m)) return { error: "No podés quitarte el rol de superadministrador ni desactivar tu propia cuenta." };
    return { error: mensajeDeErrorDb(e) };
  }
  revalidatePath("/admin/usuarios");
  return { ok: true, mensaje: "Permisos guardados. Rigen desde el próximo pedido de esa persona." };
}

const MINIMO_CLAVE = 6;

/** Valida la contraseña nueva y su repetición. */
function claveNueva(form: FormData): { clave: string; errores: Record<string, string> } {
  const clave = String(form.get("clave") ?? "");
  const repetida = String(form.get("repetida") ?? "");
  const errores: Record<string, string> = {};
  if (clave.length < MINIMO_CLAVE) errores.clave = `Tiene que tener al menos ${MINIMO_CLAVE} caracteres.`;
  else if (clave !== repetida) errores.repetida = "No coincide con la contraseña nueva.";
  return { clave, errores };
}

const CON_SUPABASE = "Este portal usa Supabase: las contraseñas se cambian desde el panel de Supabase.";

/** Guarda la contraseña (bcrypt, como el resto) y lo anota en la auditoría sin la contraseña. */
async function guardarClave(uid: string, clave: string, actor: string, propia: boolean) {
  await conBase({ rol: "servicio" }, async (q) => {
    const r = await q("update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 10)) where id = $1 returning id", [uid, clave]);
    if (!r.length) throw Object.assign(new Error("no existe"), { code: "P0002" });
    await q("select public.auditar_accion($1, $2, $3, $4, $5::text::jsonb)", [
      actor, "cambiar_contrasena", "auth.users", uid, JSON.stringify({ propia }),
    ]);
  });
}

/** Un superadministrador le pone una contraseña nueva a una cuenta (por ejemplo, si la olvidó). */
export async function cambiarClaveDeCuenta(_previo: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const admin = await requerirAdmin();
  if (!esSuperadmin(admin)) return { error: "Solo un superadministrador cambia contraseñas de otras cuentas." };
  if (usaSupabase) return { error: CON_SUPABASE };
  const uid = String(form.get("uid") ?? "");
  const { clave, errores } = claveNueva(form);
  if (Object.keys(errores).length) return { error: "Revisá los campos marcados.", errores };
  try {
    await guardarClave(uid, clave, admin.id, uid === admin.id);
  } catch (e) {
    if ((e as { code?: string }).code === "P0002") return { error: "No se encontró la cuenta." };
    return { error: mensajeDeErrorDb(e) };
  }
  return { ok: true, mensaje: "Contraseña cambiada. Pasásela a la persona por un canal seguro." };
}

/** Cualquiera del equipo cambia su propia contraseña, confirmando la actual. */
export async function cambiarMiClave(_previo: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const admin = await requerirAdmin();
  if (usaSupabase) return { error: CON_SUPABASE };
  const actual = String(form.get("actual") ?? "");
  const { clave, errores } = claveNueva(form);
  if (!actual) errores.actual = "Escribí tu contraseña actual.";
  if (Object.keys(errores).length) return { error: "Revisá los campos marcados.", errores };
  try {
    const [fila] = await consultar<{ encrypted_password: string }>({ rol: "servicio" }, "select encrypted_password from auth.users where id = $1", [admin.id]);
    const hash = fila?.encrypted_password ?? "";
    const correcta = esHashScrypt(hash)
      ? verificarScrypt(actual, hash)
      : (await consultar({ rol: "servicio" }, "select 1 from auth.users where id = $1 and encrypted_password = extensions.crypt($2, encrypted_password)", [admin.id, actual])).length > 0;
    if (!correcta) return { error: "La contraseña actual no es correcta.", errores: { actual: "No es correcta." } };
    await guardarClave(admin.id, clave, admin.id, true);
  } catch (e) {
    return { error: mensajeDeErrorDb(e) };
  }
  return { ok: true, mensaje: "Listo: tu contraseña cambió. La vas a usar la próxima vez que entres." };
}
