import type { Metadata } from "next";

import { FormularioClave } from "@/components/admin/FormularioCuenta";
import { Banda, Tarjeta } from "@/components/admin/Piezas";
import { cambiarMiClave } from "@/app/admin/usuarios-acciones";
import { requerirAdmin } from "@/lib/admin/sesion";
import { NOMBRE_MODULO, NOMBRE_ROL } from "@/lib/permisos";

export const metadata: Metadata = { title: "Mi cuenta" };

/** La cuenta de quien está usando el panel: sus datos y el cambio de su contraseña. */
export default async function MiCuenta() {
  const admin = await requerirAdmin();
  return (
    <>
      <Banda titulo="Mi cuenta" bajada="Tus datos en el panel y tu contraseña." />
      <div className="adm-grilla adm-grilla--ficha">
        <div className="adm-lista">
          <Tarjeta titulo="Cambiar mi contraseña" icono="persona">
            <FormularioClave accion={cambiarMiClave} propia />
          </Tarjeta>
        </div>
        <aside className="adm-lateral">
          <Tarjeta titulo={admin.nombre}>
            <p>{admin.email}</p>
            <p>
              {NOMBRE_ROL[admin.rol]}
              {admin.rol !== "superadmin" && admin.modulos.length > 0 && ` · ${admin.modulos.map((m) => NOMBRE_MODULO[m]).join(", ")}`}
            </p>
            <p className="adm-campo__ayuda">Para cambiar tu rol o tus módulos, pedíselo a un superadministrador.</p>
          </Tarjeta>
        </aside>
      </div>
    </>
  );
}
