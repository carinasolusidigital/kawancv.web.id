import { render, screen } from "@testing-library/react";
import Home from "./Home";
import defaultContent from "../data/defaultContent";
import templates, { getTemplate, heroBgCss, resolveTemplate } from "../data/templates";
import strings from "../data/i18n";

test("getTemplate falls back to the first template", () => {
  expect(getTemplate("nope").id).toBe("developer");
  expect(new Set(templates.map((t) => t.id)).size).toBe(templates.length);
});

test("Home uses the template's labels and derives filters from categories", () => {
  const content = {
    ...defaultContent,
    portfolio: [
      { title: "A", year: "2024", category: "Kampanye", file: "/a.png" },
      { title: "B", year: "2023", category: "kampanye", file: "/b.png" },
      { title: "C", year: "2022", category: "Branding", file: "/c.png" },
    ],
  };
  render(<Home content={content} template={getTemplate("marketing")} ui={strings.id} lang="id" />);
  expect(screen.getByRole("heading", { name: "Kampanye & Karya" })).toBeInTheDocument();
  expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Semua", "Kampanye", "Branding"]);
});

test("resolveTemplate applies per-template label overrides, blanks fall back", () => {
  const t = resolveTemplate({
    template: "marketing",
    labels: { marketing: { portfolio: "Karya Saya", cta: "  ", about: "" }, developer: { skills: "X" } },
  });
  expect(t.labels.portfolio).toBe("Karya Saya");
  expect(t.labels.about).toBe("Tentang Saya");
  expect(t.labels.skills).toBe("Keahlian");
  expect(t.cta).toBe("Lihat Kampanye");
});

test("socials render only safe http(s) links; split hero shows the photo", () => {
  const content = {
    ...defaultContent,
    contact: {
      ...defaultContent.contact,
      socials: [
        { platform: "github", url: "https://github.com/contoh" },
        { platform: "x", url: "javascript:alert(1)" },
      ],
    },
  };
  const { container } = render(<Home content={content} template={getTemplate("content")} ui={strings.id} lang="id" />);
  const hrefs = [...container.querySelectorAll(".social-row a")].map((a) => a.getAttribute("href"));
  expect(hrefs).toEqual(["https://github.com/contoh"]);
  expect(container.querySelector(".hero-photo img")).toBeInTheDocument();
});

test("sections follow the saved order and hidden/empty ones are skipped", () => {
  const content = {
    ...defaultContent,
    awards: [],
    sections: [
      { id: "contact", visible: true },
      { id: "about", visible: false },
      { id: "awards", visible: true },
      { id: "skills", visible: true },
    ],
  };
  const { container } = render(<Home content={content} template={getTemplate("developer")} ui={strings.en} lang="en" />);
  expect([...container.querySelectorAll("main > section")].map((s) => s.id)).toEqual(["contact", "skills"]);
  expect(screen.getByRole("button", { name: /Send message/ })).toBeInTheDocument();
});

test("Unduh CV opens the uploaded PDF in a new tab when the owner chose upload", () => {
  const content = { ...defaultContent, settings: { ...defaultContent.settings, cvSource: "upload", cvFile: "https://x.supabase.co/cv/saya.pdf" } };
  render(<Home content={content} template={getTemplate(content.template)} ui={strings.id} lang="id" />);
  const link = screen.getByRole("link", { name: /Unduh CV/ });
  expect(link).toHaveAttribute("href", "https://x.supabase.co/cv/saya.pdf");
  expect(link).toHaveAttribute("target", "_blank");
});

test("each template keeps its own hero settings", () => {
  const content = {
    ...defaultContent,
    template: "marketing",
    heroes: {
      marketing: { style: "light", bg: "https://x.supabase.co/hero/a.jpg", dim: "75", heroLead: "Kalimat khusus marketing", roles: ["Strategi Kampanye"] },
      developer: { heroLead: "Kalimat developer" },
    },
  };
  const t = resolveTemplate(content);
  expect(t.hero).toBe("light");
  const { container } = render(<Home content={content} template={t} ui={strings.id} lang="id" />);
  expect(screen.getByText("Kalimat khusus marketing")).toBeInTheDocument();
  expect(screen.queryByText("Kalimat developer")).toBeNull();
  const hero = container.querySelector("#hero");
  expect(hero).toHaveClass("has-bg");
  // jsdom drops color-mix() styles, so check the generated CSS directly.
  expect(heroBgCss(t.heroBg, t.heroDim, "#f8fafc")).toBe(
    'linear-gradient(color-mix(in srgb, #f8fafc 75%, transparent), color-mix(in srgb, #f8fafc 75%, transparent)), url("https://x.supabase.co/hero/a.jpg") center / cover no-repeat'
  );
  // Another template ignores marketing's settings.
  expect(resolveTemplate({ ...content, template: "developer" }).hero).toBe(getTemplate("developer").hero);
});

test("heroBgCss rejects unsafe URLs", () => {
  expect(heroBgCss("javascript:alert(1)", "55", "#000")).toBeNull();
  expect(heroBgCss("", "55", "#000")).toBeNull();
});

test("portfolio preview never loads a javascript: file in its iframe or link", async () => {
  const { fireEvent } = await import("@testing-library/react");
  const content = {
    ...defaultContent,
    portfolio: [
      { title: "Jahat", category: "Web", file: "javascript:alert(document.domain)//x.pdf" },
      { title: "Aman", category: "Web", file: "/sample/cv.pdf" },
    ],
  };
  render(<Home content={content} template={getTemplate("developer")} ui={strings.id} lang="id" />);
  fireEvent.click(screen.getByRole("button", { name: /Jahat/ }));
  expect(document.querySelector("iframe")).toBeNull();
  expect([...document.querySelectorAll("a")].some((a) => /^javascript:/i.test(a.getAttribute("href") || ""))).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: /Aman/ }));
  expect(document.querySelector("iframe")).toHaveAttribute("src", "/sample/cv.pdf");
});
