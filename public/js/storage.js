import { tools } from './catalog.js';

const MAX_PROJECTS = 1000;

export function parseBackup(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.projects) || data.projects.length > MAX_PROJECTS) {
    throw new Error('La copia debe contener una lista de hasta 1000 proyectos.');
  }
  return data.projects.map(project => {
    const tool = tools.find(item => item[0] === project?.tool);
    if (!tool || typeof project.id !== 'string' || !project.id || project.id.length > 128 ||
        typeof project.text !== 'string' || project.text.length > 100000 ||
        (project.title !== undefined && typeof project.title !== 'string') ||
        (project.fields !== undefined && (!project.fields || typeof project.fields !== 'object' || Array.isArray(project.fields)))) {
      throw new Error('La copia contiene un proyecto no válido.');
    }
    const allowedFields = tool[5].map(([key]) => key);
    const fields = Object.fromEntries(allowedFields
      .filter(key => Object.hasOwn(project.fields || {}, key))
      .map(key => [key, String(project.fields[key]).slice(0, 100000)]));
    return {
      id: project.id,
      tool: tool[0],
      title: (project.title || tool[2]).slice(0, 240),
      fields,
      text: project.text,
      updated: Number.isFinite(Date.parse(project.updated)) ? new Date(project.updated).toISOString() : new Date(0).toISOString(),
    };
  });
}

export function mergeProjects(existing, imported) {
  const merged = new Map();
  for (const project of [...existing, ...imported]) {
    // A backup never overwrites a project already present on this device.
    if (!merged.has(project.id)) merged.set(project.id, project);
  }
  if (merged.size > MAX_PROJECTS) throw new Error('La copia combinada supera 1000 proyectos.');
  return [...merged.values()];
}

export function createDraftSaver(storage, options = {}) {
  const {
    delay = 250,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
    onError = () => {},
  } = options;
  let timer = null;
  let pending = null;
  function flush() {
    if (timer !== null) clearTimer(timer);
    timer = null;
    if (!pending) return true;
    const draft = pending;
    pending = null;
    try {
      storage.setItem(draft.key, draft.value);
      return true;
    } catch (error) {
      onError(error);
      return false;
    }
  }
  return {
    schedule(toolId, fields, result) {
      // Capture values now: navigating must not redirect a pending save.
      if (pending && pending.key !== 'nexa-draft-' + toolId) flush();
      if (timer !== null) clearTimer(timer);
      pending = { key: 'nexa-draft-' + toolId, value: JSON.stringify({ fields, result }) };
      timer = setTimer(flush, delay);
    },
    flush,
    cancel() {
      if (timer !== null) clearTimer(timer);
      pending = null;
      timer = null;
    },
  };
}

export function safeError(value) {
  return String(value)
    .replace(/https?:\/\/[^\s)]+/gi, '[URL omitida]')
    .replace(/AIza[\w-]{20,}/g, '[clave omitida]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token omitido]')
    .replace(/(authorization|bearer|access_token|refresh_token|id_token|token|api_key|apikey|key)\s*[:= ]\s*[^\s,;]+/gi, '$1=[oculto]')
    .slice(0, 450);
}
