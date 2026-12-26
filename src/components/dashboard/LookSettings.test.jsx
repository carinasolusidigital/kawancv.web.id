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

test("one ticked palette, a warning for colours white text can't sit on, and a flagged hex code", () => {
  const plain = { ...defaultContent, template: "developer", theme: { ...getTemplate("developer").theme } }; // = Samudra
  const { rerender } = render(<LookSettings content={plain} set={vi.fn()} />);
  expect(screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent)).toEqual(["Bawaan templat"]);
  expect(screen.getByRole("button", { name: /Kembalikan warna bawaan templat/ })).toBeDisabled();
  expect(screen.queryByRole("status")).toBeNull();
  rerender(<LookSettings content={{ ...plain, theme: { ...plain.theme, accent: "#fde68a", sidebar: "#e5e7eb" } }} set={vi.fn()} />);
  expect(screen.getAllByRole("status").map((p) => p.textContent).join(" ")).toMatch(/Warna utama terlalu terang.*Warna latar gelap terlalu terang/);
  rerender(<LookSettings content={{ ...plain, theme: { ...plain.theme, accent: "#12" } }} set={vi.fn()} />);
  expect(screen.getByLabelText("Warna utama (primary) (kode warna)")).toHaveClass("is-invalid");
});

test("a hex code typed without # gets one", () => {
  const set = vi.fn();
  render(<LookSettings content={{ ...defaultContent, template: "developer", theme: { ...getTemplate("developer").theme } }} set={set} />);
  fireEvent.change(screen.getByLabelText("Warna utama (primary) (kode warna)"), { target: { value: "ff0000" } });
  expect(set).toHaveBeenLastCalledWith("theme", expect.objectContaining({ accent: "#ff0000" }));
});
