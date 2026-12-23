import { render, screen, fireEvent, within } from "@testing-library/react";
import Editor from "./Editor";
import { sections } from "./config";

// Smoke test: every dashboard section renders without missing imports or runtime errors.
test("every dashboard section renders", async () => {
  window.scrollTo = vi.fn();
  render(<Editor session={{ user: { email: "admin@contoh.com" } }} />);
  const nav = await screen.findByRole("navigation");
  for (const s of sections) {
    fireEvent.click(within(nav).getByText(s.label));
    expect(await screen.findByRole("heading", { level: 1, name: s.label })).toBeInTheDocument();
  }
});

test("bilingual: EN switch edits translations", async () => {
  window.scrollTo = vi.fn();
  render(<Editor session={{ user: { email: "admin@contoh.com" } }} />);
  const nav = await screen.findByRole("navigation");
  fireEvent.click(within(nav).getByText("Fitur Situs"));
  fireEvent.click(await screen.findByLabelText(/Dua bahasa/));
  for (const label of ["Profil", "Sertifikat & Lainnya", "Template"]) {
    fireEvent.click(within(nav).getByText(label));
    fireEvent.click(await screen.findByRole("button", { name: /EN/ }));
    expect(screen.getByText(/Mode Bahasa Inggris/)).toBeInTheDocument();
    expect(screen.getAllByText(/\(EN\)/).length).toBeGreaterThan(0);
  }
});

test("template category filter narrows the list", async () => {
  window.scrollTo = vi.fn();
  render(<Editor session={{ user: { email: "admin@contoh.com" } }} />);
  const nav = await screen.findByRole("navigation");
  fireEvent.click(within(nav).getByText("Template"));
  const all = (await screen.findAllByText(/Sedang dipakai|Gunakan/)).length;
  fireEvent.click(screen.getByRole("button", { name: /Kreatif/ }));
  const creative = screen.getAllByText(/Sedang dipakai|Gunakan/).length;
  expect(creative).toBeLessThan(all);
  expect(screen.getByText("Fotografer")).toBeInTheDocument();
  expect(screen.queryByText("Accounting & Finance")).toBeNull();
});

test("sidebar menu is grouped into categories", async () => {
  window.scrollTo = vi.fn();
  render(<Editor session={{ user: { email: "admin@contoh.com" } }} />);
  const nav = await screen.findByRole("navigation", { name: "Menu dashboard" });
  for (const g of ["Utama", "Isi Situs", "Tampilan", "CV & Fitur", "Pengaturan"]) {
    expect(within(nav).getByRole("group", { name: g })).toBeInTheDocument();
  }
  expect(within(within(nav).getByRole("group", { name: "Isi Situs" })).getByText("Portofolio")).toBeInTheDocument();
});

test("overview quick access is grouped like the sidebar", async () => {
  window.scrollTo = vi.fn();
  render(<Editor session={{ user: { email: "admin@contoh.com" } }} />);
  const group = await screen.findByRole("region", { name: "Isi Situs" });
  expect(within(group).getByText("Portofolio")).toBeInTheDocument();
  expect(within(group).queryByText("Database")).toBeNull();
  expect(screen.getByRole("region", { name: "Pengaturan" })).toBeInTheDocument();
});
