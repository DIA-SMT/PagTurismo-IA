"use client";

/** Error fuera del panel (el ingreso): en castellano y con un botón para recargar. */
export default function ErrorDeAdmin() {
  return (
    <main className="adm-error adm-error--suelto" role="alert">
      <h1>No se pudo completar</h1>
      <p>Puede que el sistema se haya actualizado o que se haya cortado la conexión. Recargá la página y volvé a intentarlo.</p>
      <button type="button" className="adm-boton" onClick={() => window.location.reload()}>Recargar la página</button>
    </main>
  );
}
