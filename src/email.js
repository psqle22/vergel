const nodemailer = require("nodemailer");

function crearTransporte(usuario) {
  if (!process.env.GMAIL_APP_PASSWORD) return null;
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: usuario, pass: process.env.GMAIL_APP_PASSWORD },
  });
}

function cuerpoHTML(texto, ctaUrl) {
  const parrafos = String(texto || "")
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  const cta = ctaUrl
    ? `<p style="margin:0"><a href="${ctaUrl}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">Agendar una llamada</a></p>`
    : "";
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1f2937">${parrafos}${cta}<hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb"><p style="color:#9ca3af;font-size:12px">Este correo fue enviado porque encontramos tu negocio en Google Maps y no tiene sitio web. Si no querés recibir más, respondé "BAJA" y te quito de la lista.</p></div>`;
}

async function enviar(transporter, de, para, asunto, mensaje, ctaUrl, dryRun) {
  const mail = {
    from: `"${de.nombre || ""}" <${de.correo}>`,
    to: para,
    subject: asunto,
    html: cuerpoHTML(mensaje, ctaUrl),
  };
  if (dryRun) {
    console.log(`[DRY-RUN] para=${para} | asunto=${asunto}`);
    return { ok: true, dryRun: true };
  }
  const info = await transporter.sendMail(mail);
  return { ok: true, messageId: info.messageId };
}

function esHoy(fecha) {
  if (!fecha) return false;
  const d = new Date(fecha);
  const hoy = new Date();
  return d.toDateString() === hoy.toDateString();
}

module.exports = { crearTransporte, enviar, esHoy };