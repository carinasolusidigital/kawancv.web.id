// Minimal CSV for the institution import/export: quoted fields, "" escapes, CRLF, and the ";" separator
// Excel uses in Indonesian locales (picked when the header has more ";" than ",").
export function parseCsv(text) {
  const src = String(text).replace(/^\uFEFF/, "");
  const head = src.split(/\r?\n/, 1)[0];
  const sep = (head.match(/;/g) || []).length > (head.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += ch;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim()));
}

const field = (v) => (/[",;\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (rows) => "\uFEFF" + rows.map((r) => r.map((v) => field(String(v ?? ""))).join(",")).join("\r\n");

// "Siti Nur'aini" -> "siti-nuraini" (3–30 chars, the site address rules).
export const slugify = (s) =>
  String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "");

const COLS = { name: ["nama", "name", "nama lengkap"], email: ["email", "e-mail", "surel"], slug: ["alamat", "slug", "subdomain"], role: ["profesi", "jurusan", "role", "program studi", "prodi"] };

// Header row + student rows -> [{ name, email, slug, role }]; slug from the name when the column is empty.
export function studentRows(rows) {
  const [header = [], ...body] = rows;
  const idx = Object.fromEntries(Object.entries(COLS).map(([k, names]) => [k, header.findIndex((h) => names.includes(h.trim().toLowerCase()))]));
  if (idx.name < 0) throw new Error('Kolom "nama" tidak ditemukan di baris pertama.');
  return body.map((r) => {
    const get = (k) => (idx[k] >= 0 ? (r[idx[k]] || "").trim() : "");
    return { name: get("name"), email: get("email"), role: get("role"), slug: slugify(get("slug") || get("name")) };
  }).filter((x) => x.name);
}
