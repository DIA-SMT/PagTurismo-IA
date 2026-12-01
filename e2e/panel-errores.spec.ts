/**
 * Que el panel no «se caiga» con el trabajo a medio hacer: si guardar falla (el panel se actualizó mientras la
 * página estaba abierta, se cortó la conexión), avisa en castellano y recupera lo escrito al recargar; y una
 * foto grande del celular se achica en el navegador y se sube.
 */
import { expect, test } from "@playwright/test";
import sharp from "sharp";

import { CUENTAS, ingresar } from "./ayudas";

test.describe("Panel: errores y fotos", () => {
  test("si guardar falla, avisa sin romper la página y al recargar recupera lo escrito", async ({ page }) => {
    await ingresar(page, CUENTAS.cultura);
    await page.goto("/admin/eventos/nueva");
    const titulo = page.getByLabel("Título", { exact: true }).first();
    await titulo.fill("Evento escrito antes de una actualización");

    // Como esta mañana: el servidor ya no reconoce la acción de la página vieja.
    await page.route("**/admin/eventos/nueva", (ruta) =>
      ruta.request().method() === "POST" ? ruta.fulfill({ status: 404, body: "Server action not found." }) : ruta.continue());
    await page.getByRole("button", { name: /^Guardar/ }).first().click();
    const alerta = page.getByRole("alert").filter({ hasText: "No se pudo completar" });
    await expect(alerta).toBeVisible();
    await expect(alerta.getByRole("button", { name: "Recargar la página" })).toBeVisible();
    await expect(titulo).toHaveValue("Evento escrito antes de una actualización");

    await page.unroute("**/admin/eventos/nueva");
    page.on("dialog", (d) => d.accept()); // «¿Salir sin guardar?» del navegador
    await alerta.getByRole("button", { name: "Recargar la página" }).click();
    await expect(page.getByText("Recuperamos lo que habías escrito")).toBeVisible();
    await expect(page.getByLabel("Título", { exact: true }).first()).toHaveValue("Evento escrito antes de una actualización");

    await page.getByRole("button", { name: "Descartar y volver a lo guardado" }).click();
    await expect(page.getByLabel("Título", { exact: true }).first()).toHaveValue("");
  });

  test("una foto grande de celular se achica en el navegador y se sube", async ({ page }) => {
    // 4000 × 3000 con ruido: pesa más de 4 MB, el límite viejo.
    const ancho = 4000, alto = 3000;
    const ruido = Buffer.alloc(ancho * alto * 3);
    for (let i = 0; i < ruido.length; i++) ruido[i] = (i * 2654435761) >>> 24;
    const foto = await sharp(ruido, { raw: { width: ancho, height: alto, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
    expect(foto.length).toBeGreaterThan(4 * 1024 * 1024);

    await ingresar(page, CUENTAS.cultura);
    await page.goto("/admin/eventos/nueva");
    const campo = page.locator(".adm-imagen").first();
    await campo.locator('input[type="file"]').setInputFiles({ name: "IMG_celular.jpg", mimeType: "image/jpeg", buffer: foto });
    await expect(campo.locator(".adm-imagen__vista img")).toHaveAttribute("src", /\/subidas\//, { timeout: 30_000 });
    await expect(page.getByText(/No se pudo|pesa más/)).toHaveCount(0);
  });
});
