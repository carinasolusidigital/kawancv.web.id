import { render, screen, within } from "@testing-library/react";
import Header from "./Header";
import Home from "./Home";
import defaultContent from "../data/defaultContent";
import templates, { layoutLabels, resolveTemplate } from "../data/templates";
import strings from "../data/i18n";

vi.mock("../lib/supabase", () => ({ supabase: null }));

const tpl = (id) => resolveTemplate({ ...defaultContent, template: id });
const header = (id) => render(<Header content={defaultContent} template={tpl(id)} ui={strings.id} lang="id" onLang={() => {}} />);

test("every template's layout has a name in the picker", () => {
  expect(templates.filter((t) => !layoutLabels[t.layout])).toEqual([]);
  expect(templates.map((t) => t.layout)).toEqual(expect.arrayContaining(["dock", "panel", "bento", "editorial"]));
});

test("dock: one bottom bar with every link, icons and labels, no menu button or back-to-top", () => {
  const { container } = header("videographer");
  const nav = screen.getByRole("navigation", { name: "Navigasi utama" });
  expect(nav).toHaveClass("dock");
  expect(within(nav).getByRole("link", { name: /Beranda|Home/ })).toHaveAttribute("href", "#hero");
  expect(within(nav).getByRole("link", { name: /Showreel & Proyek/ })).toBeInTheDocument(); // the template's own label
  expect(nav.querySelectorAll(".nav-link i").length).toBeGreaterThan(0);
  expect(container.querySelector(".mobile-nav-toggle, .back-to-top, #header")).toBeNull();
});

test("panel: text tabs over the scrolling half, not wrapped (sticky needs the page as parent)", () => {
  const { container } = header("writer");
  const bar = container.firstElementChild;
  expect(bar.tagName).toBe("HEADER");
  expect(bar).toHaveClass("panelnav");
  expect(within(bar).getByRole("link", { name: "Tulisan Pilihan" })).toBeInTheDocument();
  expect(bar.querySelector(".nav-link i")).toBeNull();
});

test("the new layouts always show the profile photo in the hero", () => {
  for (const id of ["videographer", "writer"]) {
    const { container, unmount } = render(<Home content={defaultContent} template={tpl(id)} ui={strings.id} lang="id" />);
    expect(container.querySelector("#hero .hero-photo img")).not.toBeNull();
    unmount();
  }
  const { container } = render(<Home content={defaultContent} template={tpl("developer")} ui={strings.id} lang="id" />);
  expect(container.querySelector("#hero .hero-photo")).toBeNull(); // sidebar + pattern hero: unchanged
});

test("bento: a top pill with the owner's initials and text links; the hero is tiles with counts", () => {
  const { container } = header("musician");
  const bar = container.firstElementChild;
  expect(bar).toHaveClass("bentonav");
  expect(bar.querySelector(".bentonav-brand")).toHaveTextContent(/^[A-Z]{1,2}$/);
  expect(within(bar).getByRole("navigation", { name: "Navigasi utama" }).querySelector(".nav-link i")).toBeNull();
  const home = render(<Home content={defaultContent} template={tpl("musician")} ui={strings.id} lang="id" />).container;
  expect(home.querySelector("#hero .bento .tile-intro h1")).toHaveTextContent(defaultContent.profile.name);
  expect(home.querySelector("#hero .tile-photo img")).not.toBeNull();
  const stats = [...home.querySelectorAll(".tile-stat")].map((a) => a.textContent);
  expect(stats).toContain(`${defaultContent.portfolio.length}Rilisan & Proyek`);
  expect(home.querySelectorAll("#hero h1")).toHaveLength(1);
});

test("editorial: a masthead with the name, then the sticky links as a sibling (not inside it)", () => {
  const { container } = header("journalist");
  const [mast, nav] = container.children;
  expect(mast).toHaveClass("masthead");
  expect(within(mast).getByRole("link", { name: defaultContent.profile.name })).toHaveAttribute("href", "#hero");
  expect(nav).toHaveClass("masthead-nav");
  expect(within(nav).getByRole("link", { name: "Liputan Pilihan" })).toBeInTheDocument();
  const home = render(<Home content={defaultContent} template={tpl("journalist")} ui={strings.id} lang="id" />).container;
  expect(home.querySelector("#hero .hero-photo img")).not.toBeNull();
});
