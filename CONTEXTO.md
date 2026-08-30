# CONTEXTO DEL PROYECTO — VerdeWeb (agencia de webs para negocios locales de Colombia)

> Documento de continuación para nueva sesión. Todo lo importante para retomar sin perder contexto.

## OBJETIVO
Agencia **VerdeWeb**: cambia leads gratis a negocios locales de Colombia con 2 productos:
1. **Pipeline de leads** (scrape → mensajes IA → envío por Gmail → export WhatsApp) — probado y funcional.
2. **Landing de venta** (`web/index.html`) lista para publicar, con precios honestos + SEO + animaciones premium.

**Regla de oro:** mantener todo gratis o casi gratis. Nada de mensualidades innecesarias.

## QUÉ SE HIZO Y EN QUÉ ESTADO ESTÁ

### Git (repo local, branch `main`)
- `8891046` feat: agencia de webs para negocios locales con pipeline de leads y landing
- `53d6f00` fix: hero oscuro con lead legible, WhatsApp enmarcado en telefono y fondo animado limpio
- Sin commits nuevos aún → **hay trabajo sin commitear**: `.gitignore` (agrega `.agents/`, `*.png`), `web/index.html` (animaciones premium + video hero), `web/assets/`, y PNGs de captura.
- git global sin `user.name` → al commitear usar: `git -c user.name="lazaba038" -c user.email="lazaba038@gmail.com" commit …` (sugerido: configurar global `git config --global user.name "Tu Nombre"`).

### Pipeline de leads (`index.js` + `src/`) — FUNCIONAL Y TESTEADO
- Comandos npm: `npm run scrape`, `messages`, `send`, `export`, `status`.
- `src/osm.js` + `src/maps.js` buscan negocios por ciudad/rubro; `src/ai.js` redacta mensajes (requiere API key en `.env`); `src/email.js` envía por Gmail; `src/db.js` es SQLite; `src/export.js` genera Excel.
- `data/` y `exports/` vaciados para arranque limpio (.gitignore).
- `config.json` YA ACTUALIZADO: `ciudad: Pereira`, `categorias: [restaurante, cafeteria, bar, comida_rapida]`, agencia **Vergel**. Siguen placeholder: `cta_url` (`wa.me/573000000000`) y `gmail.usuario` (`hola@vergel.co`) → reemplazar cuando exista WhatsApp/email real.

### Landing (`web/index.html`) — un solo archivo + assets
- Marca: **Vergel** (decidida 2026-08-30: una palabra, cálida, ni corporativa ni jerga). Paleta **amarillo + negro** (`--oro:#FFD400`, `--verde:#0C0B08` negro, `--coral:#FF5A00`, tipografía Bricolage Grotesque + Work Sans + IBM Plex Mono).
- Precios (honestos, pago único + mensualidad): Arranque $119.000+35k/mes, **Crece $219.000+45k/mes (destacado)**, Todo Incluido $299.000+55k/mes (bot WhatsApp real). Nota al pie: mensualidad cubre hosting/dominio/bot.
- SEO: sección `#seo`, JSON-LD `ProfessionalService` válido con planes en COP, metacanónicos "Desde $119.000".
- Clon fake de WhatsApp en el hero (enmarcado en `.telefono`).
- **Media hero real:** `web/assets/hero-backdrop.mp4` (1280×720, 6s, loop muted, autoplay) generado por el usuario vía Higgsfield/otro + `hero-backdrop.jpg` como poster. Se muestra con `mix-blend-mode: screen; opacity:.6; filter:saturate(1.25) contrast(1.15)` + degradé oscuro a la izquierda para legibilidad del texto. Usuario lo vio "un poco borroso": se mejoró con screen blend + más contraste.
- **Animaciones premium (verificadas, 0 errores de consola):** faro dorado que sigue el cursor, parallax/desvanecido del hero, sombra dinámica en nav, shine en tarjetas, halos pulsantes en teléfono y botón flotante, manchas animadas en precios, grano de película (body::after), subrayado con gradiente animado, reveals escalonados, marquee de rubros.
- Preview local: `node servidor-web.js` en **http://localhost:4173** (PID en `servidor.pid.txt`).

### Higgsfield — CONFIGURADO pero PLAN FREE NO GENERA
- CLI instalado+autenticado: `C:\Users\LENOVO LOQ\AppData\Roaming\npm\higgsfield.cmd` (el binario está pero **%APPDATA%\npm no está en el PATH de la sesión**; agregado al PATH de usuario para futuras terminales).
- Cuenta: `asrz4656@gmail.com`, **plan free, 10 credits**. El API **rechaza todo job** con `job_minimum_basic_plan_required` → hay que pagar plan **Starter ~$15-19/mes**.
- MCP `https://mcp.higgsfield.ai/mcp` ya registrado en `C:\Users\LENOVO LOQ\.config\opencode\opencode.jsonc`, y `skills.paths` apunta a `C:\Users\LENOVO LOQ\Downloads\agent\.agents\skills` (8 skills de higgsfield instaladas ahí).
- **Acción requerida por el usuario:** reiniciar opencode para que carguen MCP + skills.
- Cuando se pague Basic: generar imagen/video con MCP y reemplazar el hero (slots `.hero-media` ya listos).

### Prompt de video perfecto (estilo Nequi/fintech amigable, en amarillo)
> Friendly flat-illustration style, warm and inviting like Nequi's app. A small Colombian business team — happy barber, baker and shop owner with round simple faces — working together around a laptop, big smiling characters with soft shadows, bold rounded shapes, overflowing organic yellow blobs in background, deep black background with vibrant yellow #FFD400 accents, smooth gentle movement, warm lighting, storybook illustration, subtle floating shapes, 8 seconds, loopable, NO photorealism, NO 3D.

### Alternativa gratis de imágenes (sin cuenta, sin watermark)
Pollinations: `https://image.pollinations.ai/prompt/<prompt-encoded>?width=1536&height=864&model=flux&nologo=true` (usado para `hero-backdrop.jpg`).

### Entorno técnico
- Windows, PowerShell 5.1, Node v22.18.0, npm 10.9.3. Python instalado (Python314 en PATH).
- Chrome en `C:\Users\LENOVO LOQ\AppData\Local\Google\Chrome\Application\chrome.exe`. Playwright MCP verifica la web (el modelo NO puede ver capturas PNG; medir por `playwright_browser_evaluate`).
- Escritura de archivos: usar herramientas dedicadas (write/edit), no Set-Content. Evitar `cd`+`&&` en PowerShell.

## PLAN DEL RESTO (por orden)

**FASE 0 — Decisiones de negocio (PARCIALMENTE HECHA):**
- ✅ Marca: **Vergel**.
- ✅ `config.json`: ciudad **Pereira**, categorías **restaurante/cafeteria/bar/comida_rapida**, agencia **Vergel**.
- ⏳ Pendiente (input del usuario): WhatsApp real (placeholder `573000000000` en web + config) y email definitivo. Recomendación email gratis/pro: comprar dominio `vergel.co` (~US$9-12/año, único pago) → **Cloudflare Pages** (hosting gratis + SSL) + **Cloudflare Email Routing** (gratis, reenvía `hola@vergel.co` al Gmail). La web ya usa `hola@vergel.co` como placeholder y FormSubmit apunta a ese endpoint (pendiente de confirmar email real).

**FASE 1 — Lanzar la landing (gratis):**
1. Datos reales en la web: email, WhatsApp (campo `CONFIG` en el JS y `#enlace-wa-*`), activar **FormSubmit** (confirmar email del endpoint).
2. Publicar `web/` en **GitHub Pages** o **Cloudflare Pages** (gratis).
3. Commit del trabajo sin commitear + CONTEXTO.md.

**FASE 2 — Media premium (opcional, requiere pagar Starter):**
4. Reiniciar opencode (carga MCP/skills).
5. Pagar plan Starter (~$15-19/mes) → generar hero image (GPT Image 2, ~8.5 cr) y/o video (Seedance 2.0, 18-72 cr según resolución; pedir plan de video al usuario). Reemplazar hero (o usar el mp4 ya generado si gusta).

**FASE 3 — Pipeline de leads a producción:**
6. Probar scrape con config real (revisar resultados de `overpass osm` vs `maps`).
7. Configurar Gmail sender (App Password en `.env`), ajustar `envios.diario` a límites seguros (usa 300/día, pausa 30s).
8. Primer lote piloto (ciudad chica, 1-2 rubros) → revisar mensajes IA → enviar.
9. Automatizar export a Excel/WhatsApp si se necesita.

## ARCHIVOS CLAVE
- `web/index.html` — landing completa (todo el CSS/JS inline).
- `web/assets/` — `hero-backdrop.mp4` (video) + `hero-backdrop.jpg` (poster).
- `config.json` — datos de negocio/pipeline (tiene placeholders).
- `index.js` + `src/{db,osm,maps,ai,email,export}.js` — pipeline.
- `CONTEXTO.md` — este documento.
- `C:\Users\LENOVO LOQ\.config\opencode\opencode.jsonc` — MCP skilllsx + higgsfield MCP.