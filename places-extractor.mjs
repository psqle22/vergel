import { writeFile } from "node:fs/promises";
import process from "node:process";

const TEXT_URL = "https://maps.googleapis.com/maps/api/place/textsearch/json";
const DETAILS_URL = "https://maps.googleapis.com/maps/api/place/details/json";
const PAGE_DELAY_MS = 2000;
const HEADERS = [
  "place_id",
  "nombre",
  "direccion",
  "telefono",
  "website",
  "tiene_web",
  "rating",
  "num_resenas",
  "nivel_precio",
  "estado",
  "categorias",
  "lat",
  "lng",
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function printHelp() {
  console.log(`
Uso: node places-extractor.mjs [opciones]

Opciones:
  --api-key <key>      Clave de Google Places API (o variable GOOGLE_MAPS_API_KEY)
  --category <categoria>  Categoría a buscar. Repetible o separada por comas.
  --city <ciudad>      Ciudad objetivo. Ej: "Buenos Aires"
  --output <archivo>   CSV de salida (default: negocios.csv)
  --max-results <n>    Máximo de resultados por categoría (default: 60)
  --verify-details     Verifica website con Place Details API (más preciso, mayor consumo)
  -h, --help           Muestra esta ayuda

Ejemplo:
  node places-extractor.mjs --category "peluqueria" --category "estetica" --city "Madrid"
`);
}

function parseArgs(argv) {
  const args = { category: [], maxResults: 60, verifyDetails: false, output: "negocios.csv" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    switch (a) {
      case "--api-key":
        args.apiKey = next();
        break;
      case "--category": {
        const value = next();
        args.category.push(...value.split(",").map((s) => s.trim()).filter(Boolean));
        break;
      }
      case "--city":
        args.city = next();
        break;
      case "--output":
        args.output = next();
        break;
      case "--max-results":
        args.maxResults = parseInt(next(), 10);
        break;
      case "--verify-details":
        args.verifyDetails = true;
        break;
      case "--help":
      case "-h":
        printHelp();
        process.exit(0);
        break;
      default:
        console.error(`Argumento desconocido: ${a}`);
        printHelp();
        process.exit(1);
    }
  }
  args.apiKey = args.apiKey || process.env.GOOGLE_MAPS_API_KEY;
  return args;
}

function toRecord(result) {
  const loc = result.geometry?.location ?? {};
  return {
    place_id: result.place_id ?? "",
    nombre: result.name ?? "",
    direccion: result.formatted_address ?? "",
    telefono: result.international_phone_number ?? result.formatted_phone_number ?? "",
    website: result.website ?? "",
    rating: result.rating ?? "",
    num_resenas: result.user_ratings_total ?? "",
    nivel_precio: result.price_level ?? "",
    estado: result.business_status ?? "",
    categorias: (result.types ?? []).join("|"),
    lat: loc.lat ?? "",
    lng: loc.lng ?? "",
  };
}

async function search(query, apiKey, maxResults) {
  const records = [];
  const seen = new Set();
  let params = new URLSearchParams({ query, key: apiKey, language: "es" });
  while (records.length < maxResults) {
    const res = await fetch(`${TEXT_URL}?${params.toString()}`, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} desde Places API`);
    const data = await res.json();
    if (data.status === "ZERO_RESULTS") break;
    if (data.status !== "OK") throw new Error(`API error: ${data.status} ${data.error_message ?? ""}`);
    for (const result of data.results) {
      if (seen.has(result.place_id)) continue;
      seen.add(result.place_id);
      records.push(toRecord(result));
      if (records.length >= maxResults) break;
    }
    if (!data.next_page_token || records.length >= maxResults) break;
    params = new URLSearchParams({ pagetoken: data.next_page_token, key: apiKey });
    await sleep(PAGE_DELAY_MS);
  }
  return records;
}

async function verifyWithDetails(record, apiKey) {
  if (!record.place_id) return record;
  const params = new URLSearchParams({
    placeid: record.place_id,
    fields: "website,international_phone_number,formatted_phone_number",
    key: apiKey,
  });
  const res = await fetch(`${DETAILS_URL}?${params.toString()}`);
  const data = await res.json();
  const r = data.result ?? {};
  record.website = r.website ?? record.website;
  record.telefono = r.international_phone_number ?? r.formatted_phone_number ?? record.telefono;
  return record;
}

function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function writeCsv(filePath, records) {
  const lines = [HEADERS.join(",")];
  for (const r of records) {
    lines.push(HEADERS.map((h) => csvEscape(r[h])).join(","));
  }
  await writeFile(filePath, "\ufeff" + lines.join("\n"), "utf8");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.apiKey) {
    console.error("Falta la API key. Usá --api-key o la variable de entorno GOOGLE_MAPS_API_KEY.");
    process.exit(1);
  }
  if (args.category.length === 0 || !args.city) {
    console.error("Faltan --category y --city.");
    printHelp();
    process.exit(1);
  }

  const all = new Map();
  for (const category of args.category) {
    const query = `${category} en ${args.city}`;
    console.log(`Buscando: ${query}`);
    const records = await search(query, args.apiKey, args.maxResults);
    console.log(`  -> ${records.length} resultados`);
    if (args.verifyDetails) {
      for (let i = 0; i < records.length; i++) {
        await verifyWithDetails(records[i], args.apiKey);
        process.stdout.write(`  verificando ${i + 1}/${records.length}`);
        process.stdout.write("\r");
        if (i % 10 === 9) await sleep(100);
      }
      console.log("");
    }
    for (const r of records) {
      r.tiene_web = r.website ? "SI" : "NO";
      all.set(r.place_id, r);
    }
  }

  await writeCsv(args.output, [...all.values()]);
  const filtered = args.output.replace(/\.csv$/i, "_sin_web.csv");
  await writeCsv(filtered, [...all.values()].filter((r) => r.tiene_web === "NO"));

  const sinWeb = [...all.values()].filter((r) => r.tiene_web === "NO").length;
  console.log("");
  console.log(`Total: ${all.size} | con web: ${all.size - sinWeb} | SIN web: ${sinWeb}`);
  console.log(`CSV completo:     ${args.output}`);
  console.log(`CSV solo sin web: ${filtered}`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});