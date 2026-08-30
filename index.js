require("dotenv").config({ quiet: true });
const fs = require("node:fs");
const path = require("node:path");
const db = require("./src/db");
const osm = require("./src/osm");
const maps = require("./src/maps");
const ai = require("./src/ai");
const email = require("./src/email");
const exporter = require("./src/export");

const CONFIG_FILE = path.join(__dirname, "config.json");

function cargarConfig() {
  if (!fs.existsSync(CONFIG_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  } catch (err) {
    console.error("config.json inválido:", err.message);
    return {};
  }
}

function parsearArgs(argv) {
  const params = {};
  const flags = new Set();
  const posicionales = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        params[key] = params[key] !== undefined ? [].concat(params[key], next) : next;
        i++;
      } else {
        flags.add(key);
      }
    } else {
      posicionales.push(a);
    }
  }
  return { params, flags, posicionales };
}

function valorUnico(params, nombre, defecto) {
  const v = params[nombre];
  if (v === undefined) return defecto;
  return Array.isArray(v) ? v[0] : v;
}

function valorLista(params, nombre, defecto) {
  const v = params[nombre];
  if (v === undefined) return defecto;
  const arr = Array.isArray(v) ? v : [v];
  return arr.flatMap((x) => String(x).split(",").map((s) => s.trim()).filter(Boolean));
}

const AYUDA = `
Uso: node index.js <comando> [opciones]

Comandos:
  scrape    Busca negocios y los guarda en data/leads.json
             --ciudad <ciudad> --categorias <a,b> --fuente osm|maps|ambas
             --max-maps <n> (por categoría) --headful (Chrome visible)
  messages  Genera mensajes personalizados con IA para leads sin web
             --demo (usa plantilla, sin API) --conc <n>
  send      Envía emails fríos por Gmail SMTP
             --dry-run --limite <n> --pausa <seg> --diario <n>
  export    Genera Excel/CSV de todos los leads + lista WhatsApp
  status    Resumen de la base de leads
  -h, help  Esta ayuda

Detalles y credenciales en config.json y .env
`;

async function cmdScrape(params, flags, cfg) {
  const ciudad = valorUnico(params, "ciudad", cfg.ciudad);
  const categorias = valorLista(params, "categorias", cfg.categorias);
  const fuente = valorUnico(params, "fuente", "ambas").toLowerCase();
  const maxMaps = parseInt(valorUnico(params, "max-maps", "40"), 10) || 40;
  const headless = !flags.has("headful");
  if (!ciudad || !categorias.length) {
    console.error("Necesito --ciudad y --categorias (o config.json).");
    return;
  }

  const todos = [];
  if (fuente === "osm" || fuente === "ambas") {
    console.log("=== FASE OSM (legal, gratis) ===");
    const osmLeads = await osm.scrapeOSM({ ciudad, categorias });
    todos.push(...osmLeads);
    console.log(`OSM: ${osmLeads.length} negocios`);
  }
  if (fuente === "maps" || fuente === "ambas") {
    console.log("=== FASE GOOGLE MAPS (rellena huecos) ===");
    const mapsLeads = await maps.scrapeMaps({ ciudad, categorias, maxPorCategoria: maxMaps, headless });
    todos.push(...mapsLeads);
    console.log(`Maps: ${mapsLeads.length} negocios`);
  }

  const resumen = db.upsertLeads(todos);
  const leads = db.loadLeads();
  const sinWeb = db.encuentraSinWeb(leads).length;
  console.log("");
  console.log(`Base actual: ${resumen.total} leads | agregados ${resumen.agregados} | rellenados ${resumen.rellenados}`);
  console.log(`Leads SIN sitio web: ${sinWeb}`);
}

async function cmdMessages(params, flags, cfg) {
  const leads = db.loadLeads();
  const pendientes = await ai.mensajesPendientes(leads);
  if (!pendientes.length) {
    console.log("No hay leads sin web que no tengan mensaje. Corré primero: node index.js scrape");
    return;
  }
  if (flags.has("demo")) process.env.GEMINI_API_KEY = "";
  const conc = parseInt(valorUnico(params, "conc", "2"), 10) || 2;
  console.log(`Generando ${pendientes.length} mensajes...`);
  await ai.generarMensajes(pendientes, cfg, { conc });
  db.saveLeads(leads);
  console.log(`Mensajes guardados en ${pendientes.length} leads.`);
}

async function cmdSend(params, flags, cfg) {
  const agencia = cfg.agencia || {};
  const usuario = cfg.gmail?.usuario;
  const dryRun = flags.has("dry-run");
  const transporter = dryRun ? null : email.crearTransporte(usuario);
  if (!dryRun && (!usuario || !transporter)) {
    console.error("Falta gmail.usuario en config.json y/o GMAIL_APP_PASSWORD en .env");
    return;
  }
  const limite = parseInt(valorUnico(params, "limite", "50"), 10) || 50;
  const pausa = parseInt(valorUnico(params, "pausa", String(cfg.envios?.pausa_seg || 30)), 10) || 30;
  const maxDiario = parseInt(valorUnico(params, "diario", String(cfg.envios?.diario || 300)), 10) || 300;

  const leads = db.loadLeads();
  const sinWeb = db.encuentraSinWeb(leads);
  const yaHoy = sinWeb.filter((l) => email.esHoy(l.fecha_envio)).length;
  const cupo = Math.max(0, maxDiario - yaHoy);
  const enviables = sinWeb.filter((l) => l.email && l.asunto && l.estado !== "enviado" && !email.esHoy(l.fecha_envio));
  const aEnviar = enviables.slice(0, Math.min(limite, cupo));
  const sinEmail = sinWeb.filter((l) => !l.email);

  if (!aEnviar.length) {
    console.log(`Nada que enviar. Ya enviados hoy: ${yaHoy} | cupo diario: ${maxDiario}.`);
    console.log(`Leads sin web con email conocido: ${enviables.length}`);
    console.log(`Leads sin web SIN email (van por WhatsApp/manual): ${sinEmail.length}`);
    return;
  }

  console.log(`Enviando ${aEnviar.length} de ${enviables.length} disponibles (limite ${limite}, ya hoy ${yaHoy}, cupo ${cupo})...`);
  for (let i = 0; i < aEnviar.length; i++) {
    const l = aEnviar[i];
    try {
      const r = await email.enviar(
        transporter,
        { nombre: agencia.nombre, correo: usuario },
        l.email,
        l.asunto,
        l.mensaje,
        agencia.cta_url,
        dryRun
      );
      if (!dryRun) {
        l.estado = "enviado";
        l.fecha_envio = new Date().toISOString();
        db.saveLeads(leads);
      }
      console.log(`  [${i + 1}/${aEnviar.length}] -> ${l.email} (${l.nombre}) ${r.ok ? "OK" : "FALLO"}`);
    } catch (err) {
      console.error(`  [${i + 1}/${aEnviar.length}] error ${l.email}: ${err.message}`);
    }
    if (i < aEnviar.length - 1 && !dryRun) await new Promise((r) => setTimeout(r, pausa * 1000));
  }
  console.log("Listo.");
  if (sinEmail.length) console.log(`Recordá: ${sinEmail.length} leads sin web no tienen email -> exportá la lista WhatsApp.`);
}

async function cmdExport(params, flags, cfg) {
  const leads = db.loadLeads();
  const sinWeb = db.encuentraSinWeb(leads);
  await exporter.escribirCSV("negocios.csv", leads, db.LEAD_COLS);
  await exporter.escribirCSV("negocios_sin_web.csv", sinWeb, db.LEAD_COLS);
  await exporter.escribirExcel("negocios.xlsx", leads, db.LEAD_COLS);
  await exporter.escribirExcel("negocios_sin_web.xlsx", sinWeb, db.LEAD_COLS);
  const wha = await exporter.escribirWhatsApp(sinWeb.filter((l) => l.whatsapp_msg), cfg);
  console.log(`Exportados (${leads.length} totales, ${sinWeb.length} sin web):`);
  console.log("  exports/negocios.xlsx y negocios.csv");
  console.log("  exports/negocios_sin_web.xlsx y negocios_sin_web.csv");
  console.log(`  exports/whatsapp_copiar_pegar.txt y whatsapp_enlaces.xlsx (${wha.conTelefono} teléfonos)`);
}

function cmdStatus() {
  const leads = db.loadLeads();
  if (!leads.length) {
    console.log("Base vacía. Corré: node index.js scrape");
    return;
  }
  const sinWeb = db.encuentraSinWeb(leads);
  const porEstado = {};
  for (const l of sinWeb) porEstado[l.estado || "nuevo"] = (porEstado[l.estado || "nuevo"] || 0) + 1;
  const conFuente = {};
  for (const l of leads) conFuente[l.fuente || "?"] = (conFuente[l.fuente || "?"] || 0) + 1;
  console.log(`Total leads: ${leads.length}`);
  console.log(`Sin web: ${sinWeb.length} | con web: ${leads.length - sinWeb.length}`);
  console.log(`Fuentes: ${Object.entries(conFuente).map(([k, v]) => `${k}=${v}`).join(", ")}`);
  console.log(`Por estado (sin web): ${Object.entries(porEstado).map(([k, v]) => `${k}=${v}`).join(", ") || "ninguno"}`);
}

async function main() {
  const { params, flags, posicionales } = parsearArgs(process.argv.slice(2));
  const cfg = cargarConfig();
  const cmd = posicionales[0] || "help";
  switch (cmd) {
    case "scrape": await cmdScrape(params, flags, cfg); break;
    case "messages": await cmdMessages(params, flags, cfg); break;
    case "send": await cmdSend(params, flags, cfg); break;
    case "export": await cmdExport(params, flags, cfg); break;
    case "status": cmdStatus(); break;
    default: console.log(AYUDA);
  }
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});