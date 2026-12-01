/**
 * Book de fotos del Bus Turístico, de punta a punta: se crea por la API del panel (como lo hace el guía), se
 * abre la galería pública, el carrusel pasa las fotos, y se eligen cuáles bajar (una o varias en .zip).
 */
import { expect, test, type APIRequestContext } from "@playwright/test";
import sharp from "sharp";

import { CUENTAS, ingresar, sinDesbordeHorizontal } from "./ayudas";

const color = (r: number, g: number, b: number) =>
  sharp({ create: { width: 1200, height: 800, channels: 3, background: { r, g, b } } }).jpeg().toBuffer();

async function crearBook(request: APIRequestContext) {
  const fotos = await Promise.all([color(200, 40, 40), color(40, 160, 60), color(40, 80, 200)]);
  const descriptores = fotos.map((f, i) => ({ name: `foto-${i + 1}.jpg`, type: "image/jpeg", size: f.length }));
  const r = await request.post("/api/admin/photo-books", {
    data: { title: "Recorrido de prueba E2E", tour_date: new Date().toISOString().slice(0, 10), guide_name: "Guía E2E", people_count: 12, description: "Plaza Independencia y Casa Histórica.", photos: descriptores },
  });
  expect(r.status(), await r.text()).toBe(201);
  const { data, uploads } = (await r.json()) as { data: { id: string; access_token: string }; uploads: { signedUrl: string; path: string }[] };
  for (const [i, u] of uploads.entries()) {
    const put = await request.put(u.signedUrl, { headers: { "Content-Type": "image/jpeg" }, data: fotos[i] });
    expect(put.ok()).toBeTruthy();
  }
  // Sin miniaturas, como cuando el navegador del guía no pudo achicar las fotos.
  const registro = await request.post(`/api/admin/photo-books/${data.id}/photos/register`, {
    data: { photos: uploads.map((u, i) => ({ ...descriptores[i], path: u.path })) },
  });
  expect(registro.ok(), await registro.text()).toBeTruthy();
  return data.access_token;
}

test.describe("Book de fotos", () => {
  test("carrusel, miniaturas y descarga de una o varias fotos @celular", async ({ page }) => {
    await ingresar(page, CUENTAS.buses);
    const token = await crearBook(page.request);
    await page.context().clearCookies(); // la galería es pública

    await page.goto(`/galeria/${token}`);
    await expect(page.getByRole("heading", { level: 1, name: "Recorrido de prueba E2E" })).toBeVisible();
    const contador = page.locator("p[aria-live]").filter({ hasText: "/ 3" });
    await expect(contador).toHaveText("1 / 3");
    // Solo la foto visible y las de al lado se piden en grande.
    await expect(page.locator("section[aria-roledescription='carrusel'] img")).toHaveCount(3);

    await page.getByRole("button", { name: "Foto siguiente" }).click();
    await expect(contador).toHaveText("2 / 3");
    await page.getByRole("button", { name: "Ver la foto 3" }).click();
    await expect(contador).toHaveText("3 / 3");
    await sinDesbordeHorizontal(page);

    // «Descargar fotos» abre las miniaturas con la foto actual ya elegida.
    await page.getByRole("button", { name: "Descargar fotos" }).click();
    const selector = page.getByRole("dialog", { name: "Elegí las fotos para descargar" });
    await expect(selector.getByRole("button", { name: "Foto 3" })).toHaveAttribute("aria-pressed", "true");
    await expect(selector.getByRole("link", { name: "Descargar la foto" })).toHaveAttribute("href", /\?download=1$/);

    await selector.getByRole("button", { name: "Elegir todas" }).click();
    const zip = selector.getByRole("link", { name: "Descargar 3 fotos (.zip)" });
    const href = await zip.getAttribute("href");
    expect(href).toMatch(/\/zip\?ids=/);
    const r = await page.request.get(href!);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toBe("application/zip");
    const cuerpo = await r.body();
    expect(cuerpo.subarray(0, 2).toString()).toBe("PK");
    expect(cuerpo.includes(Buffer.from("foto-2.jpg"))).toBeTruthy();

    await page.keyboard.press("Escape");
    await expect(selector).toBeHidden();
  });

  test("un book que no existe avisa en castellano", async ({ page }) => {
    await page.goto(`/galeria/${"b".repeat(48)}`);
    await expect(page.getByRole("heading", { name: "Book no disponible" })).toBeVisible();
  });
});
