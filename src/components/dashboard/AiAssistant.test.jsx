import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
// The app's confirm dialog (src/components/dashboard/dialog.jsx): press its main button.
const confirmDialog = async (name = "Lanjutkan") => fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

import AiAssistant from "./AiAssistant";
import * as content from "../../lib/content";

vi.mock("../../lib/content", () => {
  const saved = [];
  return {
    saved,
    aiAssist: vi.fn(async () => ({ role: "Guru Matematika SMA", about: "Bio khusus", skills: [], experience: [] })),
    currentSite: () => ({ id: "s1" }),
    siteFeatures: () => ({ ai_quota: 30, ai_per: "day", bilingual: true }),
    writePreview: vi.fn(),
    listCvs: vi.fn(async () => saved.map((x) => ({ ...x }))),
    saveCv: vi.fn(async (title, data) => saved.unshift({ id: saved.length + 1, title, data, created_at: "2026-12-23T00:00:00Z" })),
    deleteCv: vi.fn(async (id) => saved.splice(saved.findIndex((x) => x.id === id), 1)),
  };
});

const site = { profile: { name: "Andi", role: "Guru", about: "Bio" }, skills: [], experience: [], settings: {} };

test("a tailored CV is saved under the job's first line, reopened as the CV preview, and deleted", async () => {
  window.open = vi.fn();
  const notify = vi.fn();
  render(<AiAssistant content={site} setContent={() => {}} notify={notify} go={() => {}} />);
  fireEvent.change(screen.getByLabelText("Teks lowongan"), { target: { value: "Guru Matematika SMA Harapan\nDicari guru berpengalaman mengajar aljabar." } });
  fireEvent.click(screen.getByRole("button", { name: /Buat CV khusus/ }));
  expect(await screen.findByLabelText(/Nama CV/)).toHaveValue("Guru Matematika SMA Harapan");

  fireEvent.click(screen.getByRole("button", { name: /Simpan CV ini/ }));
  await screen.findByText("CV tersimpan");
  expect(content.saveCv).toHaveBeenCalledWith("Guru Matematika SMA Harapan", expect.objectContaining({ profile: expect.objectContaining({ role: "Guru Matematika SMA" }) }));
  expect(notify).toHaveBeenCalledWith("success", expect.stringContaining("CV disimpan"));

  fireEvent.click(screen.getByRole("button", { name: "Buka" }));
  expect(content.writePreview).toHaveBeenLastCalledWith(expect.objectContaining({ profile: expect.objectContaining({ about: "Bio khusus" }) }));
  expect(window.open).toHaveBeenCalledWith("/cv?preview=1", "_blank", "noopener");

  fireEvent.click(screen.getByRole("button", { name: "Hapus CV Guru Matematika SMA Harapan" }));
  await confirmDialog();
  await waitFor(() => expect(screen.queryByText("CV tersimpan")).toBeNull());
  expect(content.deleteCv).toHaveBeenCalledWith(1);
});

test("translation: long texts go in batches, existing English is replaced only after confirming", async () => {
  const { batches } = await import("./AiAssistant");
  const many = Array.from({ length: 130 }, (_, i) => ({ text: `tugas ${i}` }));
  expect(batches(many).map((b) => b.length)).toEqual([60, 60, 10]);
  expect(batches([{ text: "a".repeat(11000) }, { text: "b".repeat(2000) }]).map((b) => b.length)).toEqual([1, 1]); // by size too

  content.aiAssist.mockImplementation(async (task, body) => ({ items: body.items.map((t) => `EN ${t}`) }));
  const setContent = vi.fn();
  const notify = vi.fn();
  const withEn = { ...site, profile: { ...site.profile, en: { about: "Old bio" } } };
  render(<AiAssistant content={withEn} setContent={setContent} notify={notify} go={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: /Terjemahkan semua/ }));
  expect(within(await screen.findByRole("dialog")).getByText(/sudah ada akan diganti/)).toBeInTheDocument();
  expect(content.aiAssist).not.toHaveBeenCalledWith("translate", expect.anything()); // nothing sent before the answer
  await confirmDialog("Terjemahkan");
  await waitFor(() => expect(notify).toHaveBeenCalledWith("success", expect.stringContaining("diterjemahkan")));
  expect(setContent.mock.calls.at(-1)[0].profile.en).toMatchObject({ role: "EN Guru", about: "EN Bio" });
});

test("the PDF field clears after each pick, so the same file can be tried again", async () => {
  render(<AiAssistant content={site} setContent={() => {}} notify={() => {}} go={() => {}} />);
  const input = screen.getByLabelText("Berkas PDF");
  const file = new File(["x"], "cv.txt", { type: "text/plain" });
  fireEvent.change(input, { target: { files: [file] } });
  expect(input.value).toBe("");
});
