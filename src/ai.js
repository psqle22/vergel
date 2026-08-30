const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/";

const SISTEMA = `Eres un redactor de mensajes de prospección para una agencia de creación de páginas web.
Genera mensajes cortos, cercanos y profesionales en español (local de Colombia), sin promesas falsas y sin tono de spam.
Nunca inventes datos del negocio: simplemente menciona su nombre, ciudad y categoría si los hay.
Devuelve SOLO JSON con esta forma exacta:
{"asunto": "asunto del email (máx 9 palabras)", "mensaje": "cuerpo del email (máx 110 palabras, incluye nombre del negocio y una pregunta de respuesta fácil)", "whatsapp_msg": "mensaje de whatsapp (máx 45 palabras)"}`;

function jsonLimpio(texto) {
  const sinFences = texto.replace(/```json|```/g, "").trim();
  const inicio = sinFences.indexOf("{");
  const fin = sinFences.lastIndexOf("}");
  if (inicio === -1 || fin === -1) throw new Error("la IA no devolvió JSON");
  return JSON.parse(sinFences.slice(inicio, fin + 1));
}

function demoMsg(negocio, cfg) {
  const agencia = cfg.agencia || {};
  const nombre = negocio.nombre || "el negocio";
  const ciudad = negocio.ciudad || "su ciudad";
  return {
    asunto: `Web para ${nombre}`,
    mensaje: `Hola ${nombre},

Vi que en ${ciudad} tenés un negocio como este y no encontré una página web donde la gente pueda conocerte, pedirte turnos o encontrarte en Google.

Somos ${agencia.nombre || "una agencia de webs"}, ${agencia.propuesta || "creamos páginas web simples y modernas"}.

¿Te interesaría que te muestre dos ejemplos de webs que hacemos para negocios como el tuyo? Solo respondé "sí" y te lo mando.

Saludos,
${agencia.contacto || "Equipo"}`,
    whatsapp_msg: `Hola ${nombre}, vi que no tienen web en ${ciudad} y quería ofrecerles una página simple y moderna para que la gente los encuentre. ¿Les interesa ver ejemplos?`,
  };
}

async function llamarGemini(prompt, apiKey, model) {
  const res = await fetch(
    `${GEMINI_URL}${encodeURIComponent(model)}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SISTEMA }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.8, responseMimeType: "application/json" },
      }),
    }
  );
  if (!res.ok) {
    const cuerpo = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status}: ${cuerpo.slice(0, 300)}`);
  }
  const data = await res.json();
  const texto =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  if (!texto) throw new Error("Gemini no devolvió texto");
  return jsonLimpio(texto);
}

function promptPara(negocio, cfg) {
  const linea = [
    `Negocio: ${negocio.nombre || "-"}`,
    `Ciudad: ${negocio.ciudad || "-"}`,
    `Categoría: ${negocio.categorias || "-"}`,
    `Rating: ${negocio.rating ? `${negocio.rating} estrellas` : "-"}`,
  ].join("\n");
  const agencia = cfg.agencia || {};
  return `${linea}\n\nAgencia: ${agencia.nombre || "-"}\nPropuesta: ${agencia.propuesta || "-"}\nContacto: ${agencia.contacto || "-"}\nEnlace para agendar: ${agencia.cta_url || "-"}\n\nEscribí el mensaje personalizado para este negocio.`;
}

async function generarMensajes(leads, cfg, { conc = 2 } = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const conIA = Boolean(apiKey);
  const resultados = [];
  let cola = leads.map((lead) => async () => {
    let msg;
    if (conIA) {
      msg = await llamarGemini(promptPara(lead, cfg), apiKey, model);
    } else {
      msg = demoMsg(lead, cfg);
    }
    lead.asunto = msg.asunto;
    lead.mensaje = msg.mensaje;
    lead.whatsapp_msg = msg.whatsapp_msg;
    lead.estado = lead.estado || "nuevo";
    resultados.push(lead.nombre);
  });
  mientras(cola, conc);
  console.log(conIA ? `IA usó modelo ${model} (Gemini free tier)` : "Sin GEMINI_API_KEY -> mensajes demo (template). Pone la key gratis en .env para personalizar.");
  return { generados: resultados.length, conIA };
}

async function mientras(tareas, conc) {
  const pool = [];
  for (const t of tareas) {
    pool.push(t());
    if (pool.length >= conc) await Promise.race(pool);
  }
  await Promise.allSettled(pool);
}

async function mensajesPendientes(leads) {
  return leads.filter((l) => l.tiene_web !== "SI" && !l.asunto);
}

module.exports = { generarMensajes, mensajesPendientes, demoMsg };