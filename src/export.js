const fs = require("node:fs");
const path = require("node:path");
const ExcelJS = require("exceljs");

const EXPORTS_DIR = path.join(__dirname, "..", "exports");

function asegurarDir() {
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
}

function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function escribirCSV(archivo, leads, columnas) {
  asegurarDir();
  const lines = [columnas.join(",")];
  for (const l of leads) {
    lines.push(columnas.map((c) => csvEscape(l[c])).join(","));
  }
  fs.writeFileSync(path.join(EXPORTS_DIR, archivo), "\ufeff" + lines.join("\n"), "utf8");
}

async function escribirExcel(archivo, leads, columnas) {
  asegurarDir();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Negocios");
  ws.columns = columnas.map((c) => ({
    header: c,
    key: c,
    width: Math.max(c.length, c === "mensaje" ? 80 : 24),
  }));
  for (const l of leads) {
    ws.addRow(columnas.reduce((acc, c) => {
      acc[c] = l[c] ?? "";
      return acc;
    }, {}));
  }
  ws.autoFilter = { from: "A1", to: `${String.fromCharCode(64 + columnas.length)}${(leads.length || 0) + 1}` };
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
  await wb.xlsx.writeFile(path.join(EXPORTS_DIR, archivo));
}

function normalizarWhatsApp(telefono) {
  if (!telefono) return "";
  const t = String(telefono).replace(/[\s().-]/g, "");
  if (!/^\+?\d{8,15}$/.test(t)) return "";
  return t.startsWith("+") ? t.slice(1) : t;
}

async function escribirWhatsApp(leads, cfg) {
  asegurarDir();
  const lineas = [];
  const registro = [];
  for (const l of leads) {
    const numero = normalizarWhatsApp(l.telefono);
    if (!numero) continue;
    const texto = l.whatsapp_msg || demoMsgWhatsApp(l, cfg);
    lineas.push(`Tel: +${numero} | ${l.nombre} | ${texto}\n`);
    registro.push({
      telefono: `+${numero}`,
      nombre: l.nombre,
      enlace: `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`,
      mensaje: texto,
    });
  }
  fs.writeFileSync(path.join(EXPORTS_DIR, "whatsapp_copiar_pegar.txt"), lineas.join("\n"), "utf8");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("WhatsApp");
  ws.columns = [
    { header: "telefono", key: "telefono", width: 18 },
    { header: "nombre", key: "nombre", width: 30 },
    { header: "enlace", key: "enlace", width: 90 },
    { header: "mensaje", key: "mensaje", width: 80 },
  ];
  for (const r of registro) ws.addRow(r);
  ws.autoFilter = { from: "A1", to: `D${registro.length + 1}` };
  ws.getRow(1).font = { bold: true };
  await wb.xlsx.writeFile(path.join(EXPORTS_DIR, "whatsapp_enlaces.xlsx"));
  return { conTelefono: registro.length };
}

function demoMsgWhatsApp(l, cfg) {
  const a = cfg.agencia || {};
  return `Hola ${l.nombre}, vi que no tienen web en ${l.ciudad || "su ciudad"} y hacemos ${a.propuesta || "páginas web simples"}. ¿Les interesa ver ejemplos?`;
}

module.exports = { escribirCSV, escribirExcel, escribirWhatsApp, EXPORTS_DIR };