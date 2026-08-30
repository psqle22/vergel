const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const DATA_DIR = path.join(__dirname, "..", "data");
const LEADS_FILE = path.join(DATA_DIR, "leads.json");

const LEAD_COLS = [
  "nombre",
  "direccion",
  "ciudad",
  "telefono",
  "website",
  "tiene_web",
  "email",
  "rating",
  "num_resenas",
  "nivel_precio",
  "categorias",
  "lat",
  "lng",
  "fuente",
  "estado",
  "fecha_creacion",
  "fecha_envio",
  "asunto",
  "mensaje",
  "whatsapp_msg",
];

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadLeads() {
  ensureDataDir();
  if (!fs.existsSync(LEADS_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(LEADS_FILE, "utf8"));
  } catch (err) {
    console.error("No se pudo leer leads.json:", err.message);
    return [];
  }
}

function saveLeads(leads) {
  ensureDataDir();
  fs.writeFileSync(LEADS_FILE, JSON.stringify(leads, null, 2), "utf8");
}

function leadId(nombre, ciudad, direccion) {
  return crypto
    .createHash("sha1")
    .update(`${nombre}|${ciudad}|${direccion}`.toLowerCase().trim())
    .digest("hex")
    .slice(0, 12);
}

function tieneWeb(website) {
  return website && String(website).trim() ? "SI" : "NO";
}

function upsertLeads(nuevos) {
  const leads = loadLeads();
  const map = new Map(leads.map((l) => [l.id, l]));
  let agregados = 0;
  let rellenados = 0;
  const ahora = new Date().toISOString();
  for (const n of nuevos) {
    if (!n.nombre) continue;
    n.id = n.id || leadId(n.nombre, n.ciudad || "", n.direccion || "");
    n.tiene_web = tieneWeb(n.website);
    const existing = map.get(n.id);
    if (!existing) {
      n.estado = n.estado || "nuevo";
      n.fecha_creacion = n.fecha_creacion || ahora;
      map.set(n.id, n);
      agregados++;
    } else {
      let cambios = false;
      for (const k of ["telefono", "website", "direccion", "email", "rating", "num_resenas", "categorias", "lat", "lng"]) {
        if (!existing[k] && n[k] && String(n[k]).trim() !== "") {
          existing[k] = n[k];
          cambios = true;
        }
      }
      if (existing.tiene_web !== "SI" && n.website) {
        existing.website = n.website;
        existing.tiene_web = "SI";
        cambios = true;
      }
      if (cambios) rellenados++;
    }
  }
  saveLeads([...map.values()]);
  return { total: map.size, agregados, rellenados };
}

function findNoWebsite(leads) {
  return leads.filter((l) => l.tiene_web !== "SI");
}

module.exports = { loadLeads, saveLeads, upsertLeads, leadId, encuentraSinWeb: findNoWebsite, tieneWeb, LEAD_COLS };