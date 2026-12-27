import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LetterSettings, { printLetter } from "./LetterSettings";
import defaultContent from "../../data/defaultContent";

let feat = { letters: true };
const saved = [];
vi.mock("../../lib/content", () => ({
  siteFeatures: () => feat,
  listLetters: vi.fn(async () => saved.map((s, i) => ({ id: i + 1, title: s.title, data: s.data, updated_at: "2026-12-27T00:00:00Z" }))),
  saveLetter: vi.fn(async (id, title, data) => (saved.push({ title, data }), saved.length)),
  deleteLetter: vi.fn(),
  aiAssist: vi.fn(async () => ({ body: "Dengan hormat,\n\nIsi dari AI." })),
}));
const { saveLetter, aiAssist } = await import("../../lib/content");

const content = { ...defaultContent, profile: { ...defaultContent.profile, name: "Andi Pratama" }, contact: { ...defaultContent.contact, address: "Bandung" } };
const show = (props = {}) => render(<LetterSettings content={content} publicUrl="https://kawancv.web.id/andi" notify={vi.fn()} go={vi.fn()} {...props} />);
const openSaved = async () => fireEvent.click(await screen.findByRole("button", { name: /^Staf IT – PT Maju/ })); // not "Hapus ..."

beforeEach(() => vi.clearAllMocks());

test("Trial without saved letters sees only the Starter offer", async () => {
  feat = { letters: false };
  const go = vi.fn();
  show({ go });
  fireEvent.click(await screen.findByRole("button", { name: "Lihat paket" }));
  expect(go).toHaveBeenCalledWith("plan");
  expect(screen.queryByRole("button", { name: /Surat baru/ })).toBeNull();
  feat = { letters: true };
});

test("a blank new letter closes without a warning; typing makes it unsaved", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: /Surat baru/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
  await waitFor(() => expect(screen.queryByLabelText("Isi surat")).toBeNull());
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Surat baru/ }));
  fireEvent.change(await screen.findByLabelText("Nama perusahaan *"), { target: { value: "PT X" } });
  fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
  expect(await screen.findByText("Perubahan surat ini belum disimpan. Tinggalkan?")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Batal" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByLabelText("Nama perusahaan *")).toHaveValue("PT X"); // still open
});

test("fill four fields, draft from the profile, edit it, save; the letter shows date, recipient and name", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: /Surat baru/ }));
  const draft = await screen.findByRole("button", { name: /Buat isi dari profil/ });
  expect(draft).toBeDisabled(); // company and position first
  fireEvent.change(screen.getByLabelText("Nama perusahaan *"), { target: { value: "PT Maju" } });
  fireEvent.change(screen.getByLabelText("Posisi yang dilamar *"), { target: { value: "Staf IT" } });
  fireEvent.change(screen.getByLabelText("Tujuan surat"), { target: { value: "HRD Manager" } });
  fireEvent.change(screen.getByLabelText("Tanggal surat"), { target: { value: "2026-12-27" } });
  expect(screen.getByLabelText("Kota penulisan surat")).toHaveValue("Bandung");
  fireEvent.click(draft);
  const body = await screen.findByDisplayValue(/posisi Staf IT di PT Maju/);
  expect(body.value).toContain("https://kawancv.web.id/andi");
  fireEvent.change(body, { target: { value: body.value + "\n\nSaya siap bekerja di Bandung." } });
  expect(screen.getByText("Bandung, 27 Desember 2026")).toBeInTheDocument();
  expect(screen.getByText("Perihal: Lamaran Pekerjaan sebagai Staf IT")).toBeInTheDocument();
  expect(screen.getByText(/Kepada Yth\.\s+HRD Manager\s+PT Maju/)).toBeInTheDocument();
  expect(screen.getByText("Saya siap bekerja di Bandung.")).toBeInTheDocument(); // its own paragraph
  expect(screen.getByText("Andi Pratama")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Simpan surat/ }));
  await waitFor(() => expect(saveLetter).toHaveBeenCalled());
  const [id, title, data] = saveLetter.mock.calls[0];
  expect([id, title]).toEqual([null, "Staf IT – PT Maju"]);
  expect(data).toMatchObject({ company: "PT Maju", position: "Staf IT", recipient: "HRD Manager", date: "2026-12-27", city: "Bandung" });
  expect(data.body).toContain("Saya siap bekerja di Bandung.");
  expect(await screen.findByRole("button", { name: /Tersimpan/ })).toBeDisabled();
  expect(screen.getByText("Staf IT – PT Maju")).toBeInTheDocument(); // in the saved list
});

test("the AI asks before replacing text, and a cancel costs no quota", async () => {
  show();
  await openSaved();
  fireEvent.click(await screen.findByRole("button", { name: /Tulis dengan AI/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Batal" })); // "Ganti isi surat ...?"
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(aiAssist).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Tulis dengan AI/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Lanjutkan" }));
  await waitFor(() => expect(screen.getByLabelText("Isi surat")).toHaveValue("Dengan hormat,\n\nIsi dari AI."));
  expect(aiAssist).toHaveBeenCalledWith("letter", expect.objectContaining({ company: "PT Maju", position: "Staf IT", recipient: "HRD Manager" }));
  expect(screen.getByRole("button", { name: /Simpan surat/ })).toBeEnabled(); // changed since saved
});

test("the AI button waits for a profile to write from", async () => {
  render(<LetterSettings content={{ ...defaultContent, profile: {}, skills: [], tools: [], experience: [], education: [], certificates: [] }} notify={vi.fn()} go={vi.fn()} />);
  await openSaved();
  expect(await screen.findByRole("button", { name: /Tulis dengan AI/ })).toBeDisabled();
  expect(screen.getByText(/Lengkapi profil Anda/)).toBeInTheDocument();
});

test("after the package ends, saved letters can still be opened and printed, not changed", async () => {
  feat = { letters: false };
  show();
  expect(await screen.findByText(/Surat yang sudah tersimpan tetap bisa dibuka/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Surat baru/ })).toBeNull();
  await openSaved();
  expect(await screen.findByText("Surat (hanya baca)")).toBeInTheDocument();
  expect(screen.getByLabelText("Isi surat")).toBeDisabled();
  expect(screen.queryByRole("button", { name: /Simpan surat|Tersimpan/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Tulis dengan AI/ })).toBeNull();
  expect(screen.getByRole("button", { name: /Cetak \/ PDF/ })).toBeEnabled();
  feat = { letters: true };
});

test("print opens a tab with only the letter and its file name; a blocked popup is explained", async () => {
  const doc = { open: vi.fn(), write: vi.fn(), close: vi.fn(), title: "" };
  const tab = { document: doc, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
  const node = Object.assign(document.createElement("div"), { className: "letter-paper", textContent: "Dengan hormat," });
  vi.spyOn(window, "open").mockReturnValueOnce(tab).mockReturnValueOnce(null);
  expect(printLetter(node, "Surat Lamaran - Staf IT – PT Maju")).toBe(true);
  expect(doc.write.mock.calls[0][0]).toContain('<div class="letter-paper">Dengan hormat,</div>');
  expect(doc.write.mock.calls[0][0]).toContain("@page{size:A4");
  expect(doc.title).toBe("Surat Lamaran - Staf IT – PT Maju");
  expect(tab.print).toHaveBeenCalled();
  expect(tab.close).not.toHaveBeenCalled(); // stays open to print again

  const notify = vi.fn();
  show({ notify });
  await openSaved();
  fireEvent.click(await screen.findByRole("button", { name: /Cetak \/ PDF/ }));
  expect(notify).toHaveBeenCalledWith("danger", expect.stringContaining("Izinkan pop-up"));
});
