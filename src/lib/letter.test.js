import { letterBody, letterTitle, longDate, newLetter } from "./letter";

test("dates in Indonesian without a time-zone shift; a bad date is blank", () => {
  expect(longDate("2026-12-27")).toBe("27 Desember 2026");
  expect(longDate("2027-01-01")).toBe("1 Januari 2027");
  expect(longDate("")).toBe("");
  expect(longDate("27/12/2026")).toBe("");
});

test("a new letter takes the city from the contact address and today's date", () => {
  const l = newLetter({ contact: { address: "Bandung, Jawa Barat" } });
  expect(l).toMatchObject({ city: "Bandung", company: "", position: "", body: "" });
  expect(l.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(letterTitle({ ...l, position: " Staf IT ", company: "PT Maju" })).toBe("Staf IT – PT Maju");
  expect(letterTitle(l)).toBe("Surat lamaran");
});

test("the body uses the profile's real experience, education and skills, and the site link", () => {
  const c = {
    experience: [{ title: "Admin Gudang", place: "CV Sentosa", period: "2022–2025", tasks: [] }],
    education: [{ title: "S1 Manajemen", place: "Universitas Padjadjaran" }],
    skills: [{ title: "Excel" }, { title: "Inventaris" }, { title: "" }],
  };
  const body = letterBody(c, { company: " PT Maju ", position: "Staf Logistik" }, "https://kawancv.web.id/andi");
  expect(body.startsWith("Dengan hormat,\n\nMelalui surat ini, saya bermaksud mengajukan lamaran pekerjaan untuk posisi Staf Logistik di PT Maju.")).toBe(true);
  expect(body).toContain("Saya memiliki pengalaman sebagai Admin Gudang di CV Sentosa (2022–2025).");
  expect(body).toContain("Saya merupakan lulusan S1 Manajemen dari Universitas Padjadjaran.");
  expect(body).toContain("antara lain Excel dan Inventaris.");
  expect(letterBody({ skills: [{ title: "A" }, { title: "B" }, { title: "C" }] }, { company: "X", position: "Y" })).toContain("antara lain A, B, dan C.");
  expect(body).toContain("portofolio saya dapat dilihat di https://kawancv.web.id/andi");
  const bare = letterBody({}, { company: "PT Maju", position: "Staf" });
  expect(bare).not.toContain("pengalaman sebagai");
  expect(bare).not.toContain("\n\n\n"); // no empty paragraph
  expect(bare).toContain("saya lampirkan CV.");
});
