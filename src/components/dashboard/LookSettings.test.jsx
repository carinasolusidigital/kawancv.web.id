import { fireEvent, render, screen } from "@testing-library/react";
import LookSettings from "./LookSettings";
import defaultContent from "../../data/defaultContent";
import { getTemplate } from "../../data/templates";

vi.mock("../../lib/supabase", () => ({ supabase: null }));

const content = { ...defaultContent, template: "writer", theme: { ...getTemplate("writer").theme, accent: "#123456", font: "lora" } };

test("fonts change without touching colours; a palette keeps the fonts; resets go to the template's own look", () => {
  const set = vi.fn();
  render(<LookSettings content={content} set={set} />);
  expect(screen.getByText("Penulis & Copywriter")).toBeInTheDocument(); // says which template this is for
  fireEvent.change(screen.getByLabelText("Huruf isi"), { target: { value: "merriweather" } });
  expect(set).toHaveBeenLastCalledWith("theme", { ...content.theme, bodyFont: "merriweather" });
  expect([...screen.getByLabelText("Huruf isi").querySelectorAll("option")].map((o) => o.value)).not.toContain("dmserif"); // heading-only
  fireEvent.click(screen.getByRole("button", { name: /Samudra/ }));
  expect(set).toHaveBeenLastCalledWith("theme", expect.objectContaining({ accent: "#2563eb", font: "lora" }));
  fireEvent.click(screen.getByRole("button", { name: /Kembalikan warna bawaan templat/ }));
  expect(set).toHaveBeenLastCalledWith("theme", { ...getTemplate("writer").theme, font: "lora" });
  fireEvent.click(screen.getByRole("button", { name: /Kembalikan huruf bawaan templat/ }));
  expect(set).toHaveBeenLastCalledWith("theme", { ...content.theme, font: undefined, bodyFont: undefined });
});
