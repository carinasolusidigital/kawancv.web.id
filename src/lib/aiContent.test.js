import { applyImport, applyTailor, applyTranslation, cvText, tailorInput, toWhatsapp, translatable } from "./aiContent";
import { localize } from "./content";

const content = {
  template: "developer",
  settings: { bilingual: false },
  profile: { name: "Andi", role: "Pengembang", roles: ["Pemecah masalah", ""], about: "Saya pengembang.", photo: "/a.jpg" },
  skills: [{ icon: "bi-code", title: "Web", desc: "" }],
  experience: [{ title: "Staf IT", period: "2020 - Sekarang", place: "PT Maju", tasks: ["Merawat server", "", "Membuat aplikasi"] }],
  education: [],
  tools: ["React"],
  contact: { email: "a@b.c", whatsapp: "62811" },
};

test("translations land in the en overlays and show in the English site", () => {
  const slots = translatable(content);
  expect(slots.map((s) => s.text)).toEqual(["Pengembang", "Pemecah masalah", "Saya pengembang.", "Staf IT", "2020 - Sekarang", "Merawat server", "Membuat aplikasi", "Web"]);
  const out = applyTranslation(content, slots, ["Developer", "Problem solver", "I am a developer.", "IT Staff", "2020 - Present", "Maintained servers", "Built apps", "Web"]);
  expect(out.settings.bilingual).toBe(true);
  expect(out.experience[0].en.tasks).toEqual(["Maintained servers", "", "Built apps"]);
  const en = localize(out, "en");
  expect(en.profile).toMatchObject({ role: "Developer", roles: ["Problem solver", ""], about: "I am a developer.", name: "Andi" });
  expect(en.experience[0]).toMatchObject({ title: "IT Staff", place: "PT Maju", tasks: ["Maintained servers", "", "Built apps"] });
  expect(localize(out, "id").experience[0].tasks[0]).toBe("Merawat server");
  expect(content.experience[0].en).toBeUndefined(); // input untouched
});

test("import replaces only what the PDF had and keeps photo, template and settings", () => {
  const out = applyImport(content, {
    name: "Andi Saputra", role: "", about: "", email: "", phone: "0812-3456 789", address: "Bandung",
    tools: ["Vue", " "], skills: [], certificates: [{ title: "", issuer: "", year: "" }],
    experience: [{ title: "Developer", period: "2021", place: "PT X", tasks: ["Membangun API", ""] }],
    education: [{ title: "S1 Informatika", period: "2015 - 2019", place: "ITB" }],
    languages: [{ name: "Inggris", level: "advanced" }],
  });
  expect(out.profile).toMatchObject({ name: "Andi Saputra", role: "Pengembang", photo: "/a.jpg" });
  expect(out.contact).toEqual({ email: "a@b.c", whatsapp: "628123456789", address: "Bandung" });
  expect(out.tools).toEqual(["Vue"]);
  expect(out.skills).toEqual(content.skills);
  expect(out.experience).toEqual([{ title: "Developer", period: "2021", place: "PT X", tasks: ["Membangun API"] }]);
  expect(out.template).toBe("developer");
  expect(out.certificates).toBeUndefined();
});

test("phone numbers become wa.me numbers; CV text has the main facts", () => {
  expect(["08123", "+62 812-3", "62812", ""].map(toWhatsapp)).toEqual(["628123", "628123", "62812", ""]);
  const t = cvText(content);
  expect(t).toContain("Andi — Pengembang");
  expect(t).toContain("- Merawat server");
  expect(t).toContain("Tools: React");
});

test("tailored CV reorders and rewords but never drops or invents items", () => {
  const c = {
    ...content,
    profile: { ...content.profile, en: { about: "old" } },
    skills: [{ title: "A" }, { title: "B" }, { title: "C" }],
    experience: [
      { title: "Satu", tasks: ["x"], en: { tasks: ["old"] } },
      { title: "Dua", tasks: ["y", "z"] },
    ],
    settings: { cvSource: "upload" },
  };
  expect(tailorInput(c).experience.map((x) => x.index)).toEqual([0, 1]);
  const out = applyTailor(c, { role: "Data Analyst", about: "Ringkas.", skills: [2, 9, 2, 0], experience: [{ index: 1, tasks: ["z", "y", " "] }, { index: 7, tasks: ["palsu"] }] });
  expect(out.profile).toMatchObject({ role: "Data Analyst", about: "Ringkas.", name: "Andi" });
  expect(out.profile.en).toBeUndefined();
  expect(out.skills.map((s) => s.title)).toEqual(["C", "A", "B"]);
  expect(out.experience).toEqual([{ title: "Dua", tasks: ["z", "y"] }, { title: "Satu", tasks: ["x"] }]);
  expect(out.settings.cvSource).toBe("builtin");
  expect(c.experience[0].en).toBeDefined(); // input untouched
});
