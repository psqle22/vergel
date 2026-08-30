const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright-core");

const RUTAS_CHROME = [
  path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
  path.join(process.env.PROGRAMFILES || "", "Google", "Chrome", "Application", "chrome.exe"),
  path.join(process.env["PROGRAMFILES(X86)"] || "", "Google", "Chrome", "Application", "chrome.exe"),
  path.join(process.env["PROGRAMFILES(X86)"] || "", "Microsoft", "Edge", "Application", "msedge.exe"),
  path.join(process.env.PROGRAMFILES || "", "Microsoft", "Edge", "Application", "msedge.exe"),
].filter(Boolean);

function detectarChrome() {
  for (const r of RUTAS_CHROME) {
    if (fs.existsSync(r)) return r;
  }
  throw new Error("No encontré Chrome ni Edge. Instalá Chrome e intentá de nuevo.");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

function perfilTemporal() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "maps-scrape-"));
}

async function aceptarCookies(page) {
  try {
    const boton = page.getByRole("button", { name: /Aceptar todo|Accept all/i });
    if (await boton.isVisible({ timeout: 4000 })) await boton.click();
  } catch {
    /* sin banner */
  }
}

async function extraerListado(card) {
  const datos = { nombre: "", rating: "", num_resenas: "", categoria_direccion: "" };
  const titulo = card.locator(".fontHeadlineSmall").first();
  datos.nombre = (await titulo.innerText().catch(() => "")) || (await card.innerText().catch(() => "").then((t) => t.split("\n")[0]));
  const etiqueta = card.locator('span[role="img"]').first();
  const aria = await etiqueta.getAttribute("aria-label").catch(() => "");
  if (aria) {
    const m = aria.match(/([\d.,]+)\s*de 5\s*·\s*([\d.]+)/);
    if (m) {
      datos.rating = m[1].replace(",", ".");
      datos.num_resenas = m[2].replace(/\./g, "");
    }
  }
  const meta = card.locator(".fontBodyMedium").first();
  datos.categoria_direccion = await meta.innerText().catch(() => "");
  return datos;
}

const REGEX_TEL = /\+?[\d\s().-]{7,}$/;

function limpiarTelefono(texto) {
  const limpio = (texto || "").trim();
  if (/^[\d\s().+-]+$/.test(limpio)) return limpio;
  return "";
}

async function extraerDetalle(page, intentos = 3) {
  const detalle = { telefono: "", website: "" };
  for (let i = 0; i < intentos; i++) {
    try {
      await page.waitForSelector('h1, [role="main"] h1, [role="main"]', { timeout: 12000 });
      break;
    } catch {
      await sleep(1500);
    }
  }
  try {
    const telefonoSel = page.locator('[data-item-id*="phone"]').first();
    if (await telefonoSel.count()) {
      const attr = await telefonoSel.getAttribute("data-item-id").catch(() => "");
      const m = attr ? attr.match(/tel:([+\d\s().-]+)/) : null;
      if (m) {
        detalle.telefono = m[1].trim();
      } else {
        const texto = await telefonoSel.innerText().catch(() => "");
        detalle.telefono = limpiarTelefono(texto);
      }
    }
  } catch {
    /* sin teléfono */
  }
  try {
    const links = await page.locator('a[href^="http"]').evaluateAll((as) => as.map((a) => a.href));
    const externos = links.filter(
      (h) => !/google\.com\/maps\/place/.test(h) && !/webcache\.google/.test(h) && /^https?:\/\//i.test(h)
    );
    detalle.website = externos[0] || "";
    if (!detalle.website) {
      const dominio = links.find((h) => /\/maps\/place\/.*\/website/.test(h));
      if (dominio) detalle.website = dominio;
    }
  } catch {
    /* sin web */
  }
  return detalle;
}

async function scrapeMaps({ ciudad, categorias, maxPorCategoria = 40, headless = true }) {
  const executablePath = detectarChrome();
  const browser = await chromium.launch({
    headless,
    executablePath,
    userDataDir: perfilTemporal(),
    args: ["--disable-blink-features=AutomationControlled", "--no-first-run", "--disable-default-apps", "--window-size=1366,900"],
  });

  const context = await browser.newContext({
    userAgent: USER_AGENT,
    locale: "es-ES",
    viewport: { width: 1366, height: 900 },
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });

  const resultados = [];
  try {
    for (const categoria of categorias) {
      const query = `${categoria} en ${ciudad}`;
      console.log(`  [maps] buscando: ${query}`);
      const page = await context.newPage();
      try {
        await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(query)}`, {
          waitUntil: "domcontentloaded",
          timeout: 60000,
        });
        await aceptarCookies(page);
        const feed = page.locator('[role="feed"]');
        await feed.first().waitFor({ timeout: 30000 });
        for (let i = 0; i < 8; i++) {
          await feed.first().hover().catch(() => {});
          await page.mouse.wheel(0, 6000);
          await sleep(1200 + Math.random() * 600);
        }
        const tarjetas = await page.locator("a.hfpxzc").all();
        console.log(`    -> ${tarjetas.length} tarjetas visibles`);

        const paginas = [];
        for (const t of tarjetas.slice(0, maxPorCategoria)) {
          const href = await t.getAttribute("href").catch(() => "");
          if (!href) continue;
          const lista = await extraerListado(t);
          paginas.push({ href, ...lista });
        }

        for (let i = 0; i < paginas.length; i++) {
          const p = paginas[i];
          const tab = await context.newPage();
          try {
            await tab.goto(p.href, { waitUntil: "domcontentloaded", timeout: 45000 });
            const detalle = await extraerDetalle(tab);
            resultados.push({
              nombre: p.nombre,
              direccion: p.categoria_direccion || "",
              telefono: detalle.telefono,
              website: detalle.website,
              rating: p.rating,
              num_resenas: p.num_resenas,
              categorias: "",
              ciudad,
              fuente: "maps",
            });
            console.log(`      [${i + 1}/${paginas.length}] ${p.nombre || "(sin nombre)"} | tel:${detalle.telefono || "-"} | web:${detalle.website || "NO"}`);
          } catch (err) {
            console.log(`      [${i + 1}/${paginas.length}] error en ${p.nombre || "tarjeta"}: ${err.message}`);
          } finally {
            await tab.close().catch(() => {});
          }
          await sleep(400 + Math.random() * 700);
        }
      } catch (err) {
        console.error(`    -> error de búsqueda: ${err.message}`);
      } finally {
        await page.close().catch(() => {});
      }
      await sleep(2000);
    }
    console.log(`  [maps] total extraídos: ${resultados.length}`);
  } finally {
    await browser.close().catch(() => {});
  }
  return resultados;
}

module.exports = { scrapeMaps };