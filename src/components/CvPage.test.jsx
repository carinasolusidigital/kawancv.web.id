import { render, screen } from "@testing-library/react";
import { CvDocument, cvShowsPhoto, cvTemplates } from "./CvPage";
import defaultContent from "../data/defaultContent";

test("CV lists experience and hides sections switched off", () => {
  const content = {
    ...defaultContent,
    sections: defaultContent.sections.map((s) => (s.id === "awards" ? { ...s, visible: false } : s)),
  };
  render(<CvDocument content={content} lang="id" showPhoto={false} />);
  expect(screen.getByRole("heading", { name: "Pengalaman Kerja" })).toBeInTheDocument();
  expect(screen.getByText(defaultContent.experience[0].title)).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Penghargaan" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Sertifikat" })).toBeInTheDocument();
});

test.each(cvTemplates.map((t) => t.id))("CV template %s renders name, contact and experience", (id) => {
  const { container } = render(<CvDocument content={defaultContent} lang="id" showPhoto template={id} />);
  expect(container.querySelector(`.cvt-${id}`)).not.toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: defaultContent.profile.name })).toBeInTheDocument();
  expect(screen.getByText(defaultContent.experience[0].title)).toBeInTheDocument();
  expect(screen.getAllByText(new RegExp(defaultContent.contact.email.replace(".", "\\.") )).length).toBeGreaterThan(0);
});

test("CV page uses the owner's template and offers no public template picker", async () => {
  const { default: CvPage } = await import("./CvPage");
  const content = { ...defaultContent, settings: { ...defaultContent.settings, cvTemplate: "modern" } };
  const mod = await import("../lib/content");
  vi.spyOn(mod, "loadPublicContent").mockResolvedValue(content);
  window.history.replaceState(null, "", "/cv?t=bold");
  const { container } = render(<CvPage />);
  await screen.findByRole("heading", { level: 1, name: content.profile.name });
  expect(container.querySelector(".cvt-modern")).not.toBeNull();
  expect(container.querySelector("select")).toBeNull();
  expect(container.querySelector("input[type=checkbox]")).toBeNull();
});

test("cvShowsPhoto: auto follows the template, show/hide override", () => {
  expect(cvShowsPhoto("auto", "ats")).toBe(false);
  expect(cvShowsPhoto(undefined, "modern")).toBe(true);
  expect(cvShowsPhoto("show", "ats")).toBe(true);
  expect(cvShowsPhoto("hide", "modern")).toBe(false);
});

// v43: what makes a template ATS-friendly, checked on every template that carries the badge.
test.each(cvTemplates.filter((t) => t.ats).map((t) => t.id))("ATS template %s: one column, no images, standard headings", (id) => {
  const { container } = render(<CvDocument content={defaultContent} lang="id" showPhoto={cvShowsPhoto("auto", id)} template={id} />);
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector(".cv-cols, .cv-side, table")).toBeNull();
  const headings = [...container.querySelectorAll("h2")].map((h) => h.textContent);
  expect(headings).toEqual(expect.arrayContaining(["Pengalaman Kerja", "Pendidikan"]));
});

test("ATS Modern and ATS Satu Halaman put skills right after the summary; the others keep experience first", () => {
  const order = (id) => {
    const { container, unmount } = render(<CvDocument content={defaultContent} lang="id" showPhoto={false} template={id} />);
    const h = [...container.querySelectorAll("h2")].map((x) => x.textContent);
    unmount();
    return h;
  };
  for (const id of ["ats-modern", "ats-compact"]) expect(order(id).slice(0, 3)).toEqual(["Ringkasan", "Keahlian", "Pengalaman Kerja"]);
  expect(order("ats-harvard").slice(0, 2)).toEqual(["Ringkasan", "Pengalaman Kerja"]);
});
