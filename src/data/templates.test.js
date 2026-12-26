import templates, { templateGroups } from "./templates";

test("every template is in exactly one category", () => {
  const ids = templateGroups.flatMap((g) => g.ids);
  expect([...ids].sort()).toEqual(templates.map((t) => t.id).sort());
});

import { FONT_CHOICES, getTemplate, lookFonts, withTemplate } from "./templates";

test("v40: every template keeps its own colours and fonts when switching back and forth", () => {
  const mine = { accent: "#111111", accent2: "#222222", sidebar: "#333333", font: "lora" };
  const start = { template: "developer", theme: mine };
  const onWriter = withTemplate(start, "writer");
  expect(onWriter.theme).toEqual(getTemplate("writer").theme); // never customised: its defaults
  expect(onWriter.themes.developer).toEqual(mine);
  const tweaked = { ...onWriter, theme: { ...onWriter.theme, accent: "#abcdef" } };
  const back = withTemplate(tweaked, "developer");
  expect(back.theme).toEqual(mine);
  expect(withTemplate(back, "writer").theme.accent).toBe("#abcdef");
});

test("v40: only listed open-source fonts are used; a heading-only font is not a body font", () => {
  const tpl = getTemplate("writer"); // serif heading
  expect(lookFonts({}, tpl)).toEqual({ heading: "serif", body: "sans" });
  expect(lookFonts({ font: "playfair", bodyFont: "inter" }, tpl)).toEqual({ heading: "playfair", body: "inter" });
  expect(lookFonts({ font: "Comic Sans MS", bodyFont: "dmserif" }, tpl)).toEqual({ heading: "serif", body: "sans" });
  expect(FONT_CHOICES.filter((f) => !f.google).map((f) => f.key)).toEqual(["sans", "display", "serif"]); // loaded by index.html
  expect(FONT_CHOICES.every((f) => !f.google || /^[A-Za-z+]+(:wght@[\d;]+)?$/.test(f.google))).toBe(true);
});
