import templates, { templateGroups } from "./templates";

test("every template is in exactly one category", () => {
  const ids = templateGroups.flatMap((g) => g.ids);
  expect([...ids].sort()).toEqual(templates.map((t) => t.id).sort());
});
