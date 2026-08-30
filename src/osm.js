const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const OVERPASS_URL = "https://overpass-api.de/api/interpreter";

const CATEGORIAS = {
  peluqueria: ["nwr[\"shop\"=\"hairdresser\"][\"name\"]", "nwr[\"shop\"=\"hair_removal\"][\"name\"]"],
  barberia: ["nwr[\"shop\"=\"barber\"][\"name\"]"],
  estetica: ["nwr[\"shop\"=\"beauty\"][\"name\"]", "nwr[\"shop\"=\"cosmetics\"][\"name\"]", "nwr[\"amenity\"=\"beauty_salon\"][\"name\"]"],
  uñas: ["nwr[\"shop\"=\"nail_salon\"][\"name\"]"],
  spa: ["nwr[\"shop\"=\"massage\"][\"name\"]", "nwr[\"leisure\"=\"spa\"][\"name\"]"],
  restaurante: ["nwr[\"amenity\"=\"restaurant\"][\"name\"]"],
  cafeteria: ["nwr[\"amenity\"=\"cafe\"][\"name\"]"],
  bar: ["nwr[\"amenity\"=\"bar\"][\"name\"]", "nwr[\"amenity\"=\"pub\"][\"name\"]"],
  comida_rapida: ["nwr[\"amenity\"=\"fast_food\"][\"name\"]"],
  gimnasio: ["nwr[\"leisure\"=\"fitness_centre\"][\"name\"]", "nwr[\"leisure\"=\"gym\"][\"name\"]"],
  taller_mecanico: ["nwr[\"shop\"=\"car_repair\"][\"name\"]"],
  lavanderia: ["nwr[\"shop\"=\"laundry\"][\"name\"]", "nwr[\"shop\"=\"dry_cleaning\"][\"name\"]"],
  optica: ["nwr[\"shop\"=\"optician\"][\"name\"]"],
  ferreteria: ["nwr[\"shop\"=\"hardware\"][\"name\"]"],
  ropa: ["nwr[\"shop\"=\"clothes\"][\"name\"]", "nwr[\"shop\"=\"shoes\"][\"name\"]"],
  zapateria: ["nwr[\"shop\"=\"shoes\"][\"name\"]"],
  panaderia: ["nwr[\"shop\"=\"bakery\"][\"name\"]"],
  fruteria: ["nwr[\"shop\"=\"greengrocer\"][\"name\"]"],
  carniceria: ["nwr[\"shop\"=\"butcher\"][\"name\"]"],
  dentista: ["nwr[\"amenity\"=\"dentist\"][\"name\"]"],
  veterinaria: ["nwr[\"amenity\"=\"veterinary\"][\"name\"]", "nwr[\"shop\"=\"pet\"][\"name\"]"],
  floristeria: ["nwr[\"shop\"=\"florist\"][\"name\"]"],
  joyeria: ["nwr[\"shop\"=\"jewelry\"][\"name\"]", "nwr[\"shop\"=\"jeweller\"][\"name\"]"],
  peluqueria_mascotas: ["nwr[\"shop\"=\"pet_grooming\"][\"name\"]"],
  inmobiliaria: ["nwr[\"office\"=\"estate_agent\"][\"name\"]"],
  abogado: ["nwr[\"office\"=\"lawyer\"][\"name\"]", "nwr[\"amenity\"=\"lawyer\"][\"name\"]"],
  contador: ["nwr[\"office\"=\"accountant\"][\"name\"]"],
};

const BORRAR_PLATAFORMAS = /(facebook\.com|instagram\.com|youtube\.com|wa\.me|whatsapp\.com|t\.me|linkedin\.com|tripadvisor|x\.com|twitter\.com)/i;

function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function obtenerBBox(ciudad) {
  const url = `${NOMINATIM_URL}?q=${encodeURIComponent(ciudad)}&format=jsonv2&limit=1&accept-language=es`;
  const res = await fetch(url, { headers: { "User-Agent": "agencia-local/0.1 (prospeccion propia)" } });
  const data = await res.json();
  if (!data.length) throw new Error(`No encontré la ciudad "${ciudad}" en OpenStreetMap`);
  const lugar = data[0];
  const b = lugar.boundingbox;
  return { minLat: parseFloat(b[0]), minLon: parseFloat(b[2]), maxLat: parseFloat(b[1]), maxLon: parseFloat(b[3]), nombre: lugar.display_name };
}

function renderBBox(b) {
  return `(${b.minLat},${b.minLon},${b.maxLat},${b.maxLon})`;
}

function construirQuery(selectors, bbox) {
  const body = selectors.map((s) => `  ${s}${renderBBox(bbox)};`).join("\n");
  return `[out:json][timeout:90];\n(\n${body}\n);\nout body center tags;`;
}

function propiedadesWeb(tags) {
  const candidatos = [
    tags["contact:website"],
    tags.website,
    tags["website:es"],
    tags["website:en"],
    tags.url,
    tags["contact:facebook"],
  ].filter(Boolean);
  return candidatos.find((u) => /^https?:\/\//i.test(u) && !BORRAR_PLATAFORMAS.test(u)) || candidatos[0] || "";
}

function elementToLead(el, ciudad) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat ?? "";
  const lng = el.lon ?? el.center?.lon ?? "";
  return {
    nombre: t.name || "",
    direccion: [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ") || "",
    ciudad: t["addr:city"] || ciudad,
    telefono: t.phone || t["contact:phone"] || "",
    website: propiedadesWeb(t),
    email: t.email || t["contact:email"] || "",
    categorias: (t.shop ? `shop:${t.shop}` : t.amenity ? `amenity:${t.amenity}` : "") || "",
    lat,
    lng,
    fuente: "osm",
  };
}

async function consultarOverpass(query) {
  const url = `${OVERPASS_URL}?data=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { "User-Agent": "agencia-local/0.1 (prospeccion propia)" }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`Overpass respondió HTTP ${res.status}`);
  const data = await res.json();
  if (data.remark) console.warn("  aviso Overpass:", data.remark);
  return data.elements || [];
}

async function scrapeOSM({ ciudad, categorias, sobreescribirPosicion = false }) {
  console.log(`Busco bbox de "${ciudad}" en OpenStreetMap...`);
  const bbox = await obtenerBBox(ciudad);
  console.log(`  bbox OK: ${bbox.nombre}`);

  const todos = [];
  for (const cat of categorias) {
    const clave = cat.toLowerCase().trim();
    let selectors = CATEGORIAS[clave];
    if (!selectors) selectors = [`nwr[\"name\"~\"${escaparRegex(clave)}\",i][\"name\"]`];
    console.log(`  [osm] "${cat}" -> ${selectors.length} selector(es)`);
    const query = construirQuery(selectors, bbox);
    try {
      const elements = await consultarOverpass(query);
      const leads = elements.map((el) => elementToLead(el, ciudad));
      const conNombre = leads.filter((l) => l.nombre);
      todos.push(...conNombre);
      console.log(`    -> ${conNombre.length} negocios`);
    } catch (err) {
      console.error(`    -> error: ${err.message}`);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return todos;
}

module.exports = { scrapeOSM, CATEGORIAS };