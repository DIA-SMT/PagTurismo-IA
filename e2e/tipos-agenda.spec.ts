/** El equipo suma tipos, categorías y temas por su cuenta: desde la ficha del evento y desde su pantalla. */
import { expect, test, type Page } from "@playwright/test";

import { CUENTAS, ingresar, sinDesbordeHorizontal } from "./ayudas";

test.describe.configure({ mode: "serial" });

const dentroDe = (dias: number) => `${new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10)}T18:00`;
const tipo = (page: Page) => page.getByLabel("Tipo", { exact: true });

/** Escribe el título cuando el formulario ya responde (si no, React vuelve al valor inicial). */
async function empezarEvento(page: Page, titulo: string) {
  await page.goto("/admin/eventos/nueva");
  await expect(async () => {
    await page.getByLabel("Título", { exact: true }).fill(titulo);
    await expect(page.getByText("Hay cambios sin guardar.")).toBeVisible({ timeout: 2000 });
  }).toPass();
}

test.describe("Tipos y categorías de la agenda", () => {
  test("Cultura agrega un tipo y una categoría mientras carga el evento, sin perder lo escrito", async ({ page }) => {
    await ingresar(page, CUENTAS.cultura);
    await empezarEvento(page, "Ronda de cuentos E2E");
    await expect(tipo(page).locator("option")).toHaveText([
      "Fecha del calendario", "Festividad", "Espectáculo", "Feria", "Taller", "Taller de verano", "Evento deportivo", "Otro",
    ]);

    // Enter agrega el tipo: no envía la ficha.
    await page.getByRole("button", { name: "Agregar tipo" }).click();
    await page.getByLabel("Agregar tipo: nombre").fill("Ronda de lectura");
    await page.getByLabel("Agregar tipo: nombre").press("Enter");
    await expect(tipo(page)).toHaveValue("ronda-de-lectura");
    await expect(tipo(page).locator("option:checked")).toHaveText("Ronda de lectura");
    await expect(page).toHaveURL(/\/nueva$/);

    await page.getByLabel("Teatro", { exact: true }).check({ force: true });
    await page.getByRole("button", { name: "Agregar categoría" }).click();
    await page.getByLabel("Agregar categoría: nombre").fill("Talleres de verano");
    await page.screenshot({ path: test.info().outputPath("agregar.png") });
    await page.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "Talleres de verano" })).toBeChecked();
    await expect(page.getByLabel("Teatro", { exact: true })).toBeChecked();
    await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Ronda de cuentos E2E");
    // Los temas son de Turismo: la cuenta de Cultura los elige, pero no los administra.
    await expect(page.getByRole("button", { name: "Agregar tema" })).toHaveCount(0);

    await page.getByLabel("Resumen", { exact: true }).fill("Cuentos leídos en voz alta.");
    await page.getByLabel("Inicio", { exact: true }).fill(dentroDe(5));
    await page.getByRole("button", { name: "Guardar y publicar" }).click();
    await expect(page.getByText("La ficha se creó.")).toBeVisible();

    await page.goto("/agenda/ronda-de-cuentos-e2e");
    await expect(page.getByText("Ronda de lectura", { exact: true })).toBeVisible();
    await page.goto("/agenda?categoria=talleres-de-verano");
    await expect(page.getByRole("heading", { name: "Ronda de cuentos E2E" }).first()).toBeVisible();
  });

  test("agregar uno que ya existe lo elige, sin repetirlo", async ({ page }) => {
    await ingresar(page, CUENTAS.cultura);
    await empezarEvento(page, "Repetido E2E");
    await page.getByRole("button", { name: "Agregar tipo" }).click();
    await page.getByLabel("Agregar tipo: nombre").fill("TALLER  de verano");
    await page.getByLabel("Agregar tipo: nombre").press("Enter");
    await expect(tipo(page)).toHaveValue("taller-de-verano");
    await expect(tipo(page).locator("option", { hasText: /verano/i })).toHaveCount(1);
  });

  test("en su pantalla: el identificador se completa solo, y no se quita un tipo que se usa", async ({ page }) => {
    await ingresar(page, CUENTAS.cultura);
    await page.goto("/admin/categorias-agenda");
    const tipos = page.locator("fieldset.adm-grupo", { has: page.locator("legend", { hasText: /^Tipos/ }) });
    await expect(async () => {
      await page.getByRole("button", { name: "Agregar tipo" }).click();
      await expect(tipos.locator(".adm-lista__item")).toHaveCount(9, { timeout: 2000 });
    }).toPass();
    const nuevo = tipos.locator(".adm-lista__item").last();
    await nuevo.getByLabel("Nombre").fill("Visita guiada");
    await nuevo.getByLabel("Nombre").blur();
    await expect(nuevo.getByLabel("Identificador")).toHaveValue("visita-guiada");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Guardado. Ya se ve en el sitio.")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("pantalla.png") });

    // El evento de la prueba anterior usa «Ronda de lectura».
    await tipos.getByRole("button", { name: "Quitar el elemento 8" }).click();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText(/No se puede quitar porque la usan eventos: «ronda-de-lectura» \(Ronda de cuentos E2E\)/)).toBeVisible();
  });

  test("el superadmin también suma un tema, que aparece en la portada con la foto genérica", async ({ page }) => {
    await ingresar(page, CUENTAS.superadmin);
    await empezarEvento(page, "Con tema E2E");
    await page.getByRole("button", { name: "Agregar tema" }).click();
    await page.getByLabel("Agregar tema: nombre").fill("Verano E2E");
    await page.getByLabel("Agregar tema: nombre").press("Enter");
    await expect(page.getByRole("checkbox", { name: "Verano E2E" })).toBeChecked();
    await page.goto("/");
    await expect(page.locator("#que-hacer").getByRole("link", { name: /Verano E2E/ })).toHaveCount(1);
    expect((await page.goto("/que-hacer/verano-e2e"))?.status()).toBe(200);
  });

  test("quien no configura el módulo no ve los botones", async ({ page }) => {
    await ingresar(page, CUENTAS.editor);
    await empezarEvento(page, "Del editor E2E");
    await expect(tipo(page)).toBeVisible();
    await expect(page.locator(".adm-agregar")).toHaveCount(0);
  });

  test("en el celular el formulario entra en la pantalla", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await ingresar(page, CUENTAS.cultura);
    await empezarEvento(page, "Celular E2E");
    await page.getByRole("button", { name: "Agregar tipo" }).click();
    await page.getByLabel("Agregar tipo: nombre").scrollIntoViewIfNeeded();
    await sinDesbordeHorizontal(page);
    await page.screenshot({ path: test.info().outputPath("celular.png") });
  });
});
