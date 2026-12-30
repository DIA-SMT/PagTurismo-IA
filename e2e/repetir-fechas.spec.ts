/** Cultura carga un taller de todas las semanas de una sola vez, y el sitio lo cuenta bien. */
import { expect, test } from "@playwright/test";

import { CUENTAS, ingresar, sinDesbordeHorizontal } from "./ayudas";

const dia = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test("un taller de lunes y miércoles se carga con «Repetir cada semana» y ocupa una sola tarjeta", async ({ page }) => {
  await ingresar(page, CUENTAS.cultura);
  await page.goto("/admin/eventos/nueva");
  await expect(async () => {
    await page.getByLabel("Título", { exact: true }).fill("Taller de óleo E2E");
    await expect(page.getByText("Hay cambios sin guardar.")).toBeVisible({ timeout: 2000 });
  }).toPass();
  await page.getByLabel("Tipo", { exact: true }).selectOption("taller-de-verano");
  await page.getByLabel("Resumen", { exact: true }).fill("Taller de verano para aprender pintura.");

  await page.getByRole("button", { name: "Repetir cada semana" }).click();
  const panel = page.getByRole("group", { name: "Repetir cada semana" });
  await panel.getByRole("button", { name: "Agregar las fechas" }).click();
  await expect(panel.getByText("Elegí al menos un día de la semana.")).toBeVisible();
  await panel.getByRole("checkbox", { name: "lunes" }).check({ force: true });
  await panel.getByRole("checkbox", { name: "miércoles" }).check({ force: true });
  await panel.getByLabel("Desde qué día").fill(dia(2));
  await panel.getByLabel("Hasta qué día").fill(dia(2 + 34)); // cinco semanas justas: diez fechas
  await panel.getByLabel("Desde qué hora").fill("09:30");
  await panel.getByLabel("Hasta qué hora").fill("11:30");
  await expect(panel.locator(".adm-repetir__resumen")).toContainText("10 fechas: lunes y miércoles, de 09:30 a 11:30 h");
  await page.screenshot({ path: test.info().outputPath("repetir.png") });
  await panel.getByRole("button", { name: "Agregar las 10 fechas" }).click();

  // Cada fecha en un renglón; se cancela solo una.
  const filas = page.locator(".adm-lista__item").filter({ hasText: "09:30 h a 11:30 h" });
  await expect(filas).toHaveCount(10);
  await expect(page.getByLabel("Inicio", { exact: true })).toHaveCount(0);
  await filas.nth(1).getByRole("button", { name: /Editar/ }).click();
  await filas.nth(1).getByLabel(/^Estado/).selectOption("cancelado");
  await expect(filas.nth(1)).toContainText("cancelado");
  await page.screenshot({ path: test.info().outputPath("fechas.png") });
  await page.getByRole("button", { name: "Guardar y publicar" }).click();
  await expect(page.getByText("La ficha se creó.")).toBeVisible();

  // Aunque diga «taller» y tenga muchas fechas, está en la agenda: una tarjeta, más la fecha cancelada.
  await page.goto("/agenda?q=oleo+e2e");
  const tarjetas = page.locator(".agenda-filtrable .tarjeta-evento");
  await expect(tarjetas).toHaveCount(2);
  await expect(tarjetas.filter({ hasText: "Lunes y miércoles · hasta el" })).toHaveCount(1);
  await expect(tarjetas.first()).toContainText("09:30 a 11:30 h");
  await sinDesbordeHorizontal(page);

  await page.goto("/agenda/taller-de-oleo-e2e");
  await expect(page.locator(".serie-fechas")).toContainText("Lunes y miércoles · 09:30 a 11:30 h · hasta el");
  await expect(page.locator(".lista-fechas li:visible")).toHaveCount(4);
  await page.getByText("Ver las otras 6 fechas").click();
  await expect(page.locator(".lista-fechas li:visible")).toHaveCount(10);
  await page.screenshot({ path: test.info().outputPath("ficha.png"), fullPage: true });
});
