// Pure helpers for the AI assistant: which texts to translate, where the English goes, and how an imported CV
// lands in the content. English lives in each object's `en` overlay (see overlay() in content.js).

const TRANSLATE = { profile: ["role", "roles", "heroLead", "about"], experience: ["title", "period", "tasks"], education: ["title", "period"], skills: ["title", "desc"] };
const owners = (content, key) => (Array.isArray(content[key]) ? content[key] : [content[key]]);

// Non-empty Indonesian strings, each with the slot it came from: { key, n, f, i?, text }.
export function translatable(content) {
  const slots = [];
  Object.entries(TRANSLATE).forEach(([key, fields]) =>
    owners(content, key).forEach((o, n) =>
      fields.forEach((f) => {
        const v = o?.[f];
        if (Array.isArray(v)) v.forEach((s, i) => typeof s === "string" && s.trim() && slots.push({ key, n, f, i, text: s }));
        else if (typeof v === "string" && v.trim()) slots.push({ key, n, f, text: v });
      }),
    ),
  );
  return slots;
}

// Writes items[k] into the `en` overlay of slots[k] (replacing what was there) and turns the English version on.
export function applyTranslation(content, slots, items) {
  const out = structuredClone(content);
  slots.forEach((s, k) => {
    const o = owners(out, s.key)[s.n];
    o.en = { ...o.en };
    if (s.i === undefined) o.en[s.f] = items[k];
    else {
      o.en[s.f] = o[s.f].map((_, j) => (Array.isArray(o.en[s.f]) ? o.en[s.f][j] ?? "" : ""));
      o.en[s.f][s.i] = items[k];
    }
  });
  out.settings = { ...out.settings, bilingual: true };
  return out;
}

// 08xx / +62 8xx / 62 8xx -> 628xx, the form wa.me links need.
export const toWhatsapp = (phone = "") => {
  const d = String(phone).replace(/\D/g, "");
  return d.startsWith("0") ? "62" + d.slice(1) : d;
};

const filled = (list) => (Array.isArray(list) ? list.filter((x) => Object.values(x || {}).some((v) => (Array.isArray(v) ? v.length : String(v ?? "").trim()))) : []);

// Lays a CV read from a PDF over the content: only what the PDF had replaces the current values.
// Photo, template, settings, portfolio and everything else stay as they are.
export function applyImport(content, cv) {
  const out = structuredClone(content);
  const set = (obj, key, v) => typeof v === "string" && v.trim() && (obj[key] = v.trim());
  out.profile = { ...out.profile };
  set(out.profile, "name", cv.name);
  set(out.profile, "role", cv.role);
  set(out.profile, "about", cv.about);
  out.contact = { ...out.contact };
  set(out.contact, "email", cv.email);
  set(out.contact, "address", cv.address);
  set(out.contact, "whatsapp", toWhatsapp(cv.phone));
  const icon = content.skills?.[0]?.icon || "bi-check2-circle";
  const lists = {
    tools: (cv.tools || []).map((t) => String(t).trim()).filter(Boolean),
    skills: filled(cv.skills).map((s) => ({ icon, title: s.title || "", desc: s.desc || "" })),
    experience: filled(cv.experience).map((x) => ({ title: x.title || "", period: x.period || "", place: x.place || "", tasks: (x.tasks || []).filter((t) => t.trim()) })),
    education: filled(cv.education).map((x) => ({ title: x.title || "", period: x.period || "", place: x.place || "" })),
    certificates: filled(cv.certificates).map((x) => ({ title: x.title || "", issuer: x.issuer || "", year: x.year || "", link: "" })),
    languages: filled(cv.languages).map((x) => ({ name: x.name || "", level: x.level || "intermediate" })),
  };
  Object.entries(lists).forEach(([k, v]) => v.length && (out[k] = v));
  return out;
}

// Plain-text CV for the ATS check.
export function cvText(c) {
  const p = c.profile || {};
  return [
    [p.name, p.role].filter(Boolean).join(" — "),
    p.about,
    (c.skills || []).map((s) => `${s.title}: ${s.desc}`).join("\n"),
    "Tools: " + (c.tools || []).join(", "),
    (c.experience || []).map((x) => `${x.title}, ${x.place} (${x.period})\n${(x.tasks || []).map((t) => "- " + t).join("\n")}`).join("\n"),
    (c.education || []).map((x) => `${x.title}, ${x.place} (${x.period})`).join("\n"),
    (c.certificates || []).map((x) => `${x.title} — ${x.issuer} ${x.year}`).join("\n"),
  ]
    .filter((s) => s && s.trim())
    .join("\n\n")
    .slice(0, 20000);
}

// What the AI sees for a tailored CV: numbered skills and experience, so its answer can only point at real items.
export const tailorInput = (c) => ({
  role: c.profile?.role || "",
  about: c.profile?.about || "",
  skills: (c.skills || []).map((s, index) => ({ index, title: s.title, desc: s.desc })),
  tools: c.tools || [],
  experience: (c.experience || []).map((x, index) => ({ index, title: x.title, place: x.place, period: x.period, tasks: x.tasks || [] })),
  education: (c.education || []).map((x) => x.title),
});

// Indices first in the order given (unknown and repeated ones dropped), then every item that was left out.
const reorder = (list, order) => {
  const seen = new Set(order.filter((i) => Number.isInteger(i) && i >= 0 && i < list.length));
  return [...seen, ...list.keys()].filter((i, k, all) => all.indexOf(i) === k).map((i) => list[i]);
};

// A copy of the content shaped for one job posting, for the built-in CV (/cv?preview). Nothing is dropped,
// only reordered and reworded; English overlays of changed items are removed so they cannot show stale text.
export function applyTailor(content, t) {
  const out = structuredClone(content);
  const { en, ...profile } = out.profile || {};
  out.profile = { ...profile, role: t.role?.trim() || profile.role, about: t.about?.trim() || profile.about };
  out.skills = reorder(out.skills || [], t.skills || []);
  const tasks = new Map((t.experience || []).map((x) => [x.index, (x.tasks || []).map((s) => s.trim()).filter(Boolean)]));
  out.experience = reorder(content.experience || [], (t.experience || []).map((x) => x.index)).map((x) => {
    const i = content.experience.indexOf(x);
    const { en: _en, ...rest } = structuredClone(x);
    return tasks.get(i)?.length ? { ...rest, tasks: tasks.get(i) } : rest;
  });
  out.settings = { ...out.settings, cvSource: "builtin" };
  return out;
}
