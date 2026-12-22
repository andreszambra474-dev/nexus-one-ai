import { safeError } from "./storage.js";

// La conexión y la selección de modelos son automáticas en el Worker.
// El navegador nunca recibe ni necesita la clave Gemini.
const el = id => document.getElementById(id);
let working = false;

async function generateWithAI() {
  if (working) return;
  const target = window.nexaAIContext?.();
  if (!target) return;
  const [id, , name] = target.tool;
  const values = target.values || {};
  if (!Object.values(values).some(value => String(value || "").trim())) {
    if (el("geminiStatus")) el("geminiStatus").textContent = "Completa al menos un campo para generar.";
    return;
  }

  working = true;
  const button = el("geminiGenerate");
  if (button) button.disabled = true;
  if (el("geminiStatus")) el("geminiStatus").textContent = "Generando…";
  try {
    let token = "";
    try { token = await window.nexaOneAuth?.getToken?.() || ""; } catch {}
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        messages: [{ role: "user", content: `Genera el contenido de la herramienta ${name}.` }],
        tool: { id, fields: values, currency: el("currency")?.value || "USD" },
      }),
    });
    let payload = {};
    try { payload = await response.json(); } catch {}
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    if (payload.mode !== "gemini" || !payload.text) {
      throw new Error("El servicio de IA no pudo completar la solicitud. Inténtalo de nuevo más tarde.");
    }
    if (window.nexaAIContext?.()?.tool?.[0] !== id) return;
    el("result").value = payload.text;
    window.nexaAISaveDraft?.();
    if (el("geminiStatus")) el("geminiStatus").textContent = "Contenido generado. Revísalo antes de guardar.";
  } catch (error) {
    const detail = safeError(error.message || error);
    if (el("geminiStatus")) el("geminiStatus").textContent = detail.slice(0, 180);
  } finally {
    working = false;
    if (button) button.disabled = false;
  }
}

el("geminiGenerate")?.addEventListener("click", generateWithAI);
