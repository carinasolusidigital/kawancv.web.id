// v42: cover letters (surat lamaran). The owner fills company, recipient, date and position; the body is drafted from
// the profile (or by the AI) and stays editable. Date, recipient, subject, closing and name are laid out around it.

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// "2026-12-27" -> "27 Desember 2026" (local date, so no time zone shifts it a day).
export function longDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "";
}

export const newLetter = (c = {}) => ({
  company: "",
  recipient: "",
  address: "",
  city: (c.contact?.address || "").split(",")[0].trim().slice(0, 60),
  date: today(),
  position: "",
  body: "",
});

export const letterTitle = (f) => [f.position.trim(), f.company.trim()].filter(Boolean).join(" – ").slice(0, 120) || "Surat lamaran";

// "a", "a dan b", "a, b, dan c"
const list = (a) => (a.length < 3 ? a.join(" dan ") : `${a.slice(0, -1).join(", ")}, dan ${a[a.length - 1]}`);

// The body written from the profile, without the AI: opening, background, contribution, closing.
export function letterBody(c, { company, position }, siteUrl = "") {
  const exp = (c.experience || []).find((x) => x.title?.trim());
  const edu = (c.education || []).find((x) => x.title?.trim());
  const skills = (c.skills || []).map((s) => s.title?.trim()).filter(Boolean).slice(0, 4);
  const background = [
    exp && `Saya memiliki pengalaman sebagai ${exp.title.trim()}${exp.place?.trim() ? ` di ${exp.place.trim()}` : ""}${exp.period?.trim() ? ` (${exp.period.trim()})` : ""}.`,
    edu && `Saya merupakan lulusan ${edu.title.trim()}${edu.place?.trim() ? ` dari ${edu.place.trim()}` : ""}.`,
    skills.length > 0 && `Keahlian yang saya kuasai antara lain ${list(skills)}.`,
  ].filter(Boolean);
  return [
    "Dengan hormat,",
    `Melalui surat ini, saya bermaksud mengajukan lamaran pekerjaan untuk posisi ${position.trim()} di ${company.trim()}.`,
    background.join(" "),
    `Saya yakin pengalaman dan kemampuan tersebut dapat memberikan kontribusi yang baik bagi ${company.trim()}. ` +
      `Sebagai bahan pertimbangan, bersama surat ini saya lampirkan CV${siteUrl ? `, dan portofolio saya dapat dilihat di ${siteUrl}` : ""}.`,
    "Besar harapan saya untuk dapat mengikuti tahap seleksi berikutnya dan menjelaskan kualifikasi saya lebih lanjut. Atas perhatian Bapak/Ibu, saya ucapkan terima kasih.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
