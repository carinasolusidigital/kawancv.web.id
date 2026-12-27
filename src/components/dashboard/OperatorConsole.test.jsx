import { fireEvent, render, screen, within } from "@testing-library/react";
// The app's confirm dialog (src/components/dashboard/dialog.jsx): press its main button.
const confirmDialog = async (name = "Lanjutkan") => fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

import { AiTab, BusinessMetrics, FeedbackTab, FlagsTab, MethodsTab, PaymentsTab, PricesTab, UsersTab } from "./OperatorConsole";
import { aiAssist } from "../../lib/content";
import { DEFAULT_PLANS, featuresOf } from "../../lib/plans";
import templates from "../../data/templates";

vi.mock("../../lib/supabase", () => ({ supabase: null }));
vi.mock("../../lib/content", async (orig) => ({ ...(await orig()), aiAssist: vi.fn() }));

const plans = [
  { id: "pro", kind: "pro", name: "Pro", description: "x", price: 249000, months: 12, featured: false, active: true, sort: 1, updated_at: "2026-12-01T00:00:00Z" },
  { id: "institution", kind: "institution", name: "Institusi", description: "", price: 2500000, max_sites: 300, active: true, sort: 3, updated_at: "2026-12-01T00:00:00Z" },
];

test("prices tab edits a package, keeping its id, kind and visibility", async () => {
  const calls = [];
  const rpc = async (name, args) => calls.push({ name, args });
  const onSaved = vi.fn();
  render(<PricesTab rpc={rpc} onSaved={onSaved} rows={plans} />);
  fireEvent.click(screen.getAllByRole("button", { name: /Ubah/ })[0]);
  expect(screen.getByLabelText("Jenis")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Nama paket"), { target: { value: "Premium" } });
  fireEvent.change(screen.getByLabelText("Subjudul"), { target: { value: "Paling lengkap" } });
  fireEvent.change(screen.getByLabelText("Harga (Rp)"), { target: { value: "Rp 399.000" } });
  expect(screen.getByLabelText("Harga (Rp)")).toHaveValue("399.000"); // grouped as Rupiah while typing
  expect(screen.getByLabelText("Masa aktif")).toHaveValue(1); // 12 months shows as 1 year
  expect(screen.getByLabelText("Satuan masa aktif")).toHaveValue("year");
  fireEvent.change(screen.getByLabelText("Masa aktif"), { target: { value: "2" } });
  fireEvent.click(screen.getByLabelText(/Sorot sebagai Rekomendasi/));
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  expect(await screen.findByText(/Tersimpan/)).toBeInTheDocument();
  const { p_features, ...args } = calls[0].args;
  expect(args).toEqual({ p_id: "pro", p_kind: "pro", p_name: "Premium", p_description: "x", p_price: 399000, p_sites: null, p_active: true, p_sort: 1, p_months: 24, p_days: 0,
    p_subtitle: "Paling lengkap", p_featured: true });
  expect(p_features).toEqual(featuresOf(DEFAULT_PLANS.pro.features)); // a row without features gets Pro's
  expect(onSaved).toHaveBeenCalled();
});

test("features editor: templates picked by hand, a switch, a limit and the AI period reach admin_save_plan", async () => {
  const calls = [];
  render(<PricesTab rpc={async (name, args) => calls.push(args)} onSaved={() => {}} rows={plans} />);
  fireEvent.click(screen.getAllByRole("button", { name: /Ubah/ })[0]);
  fireEvent.click(screen.getAllByLabelText("Pilih sendiri")[0]); // site templates: first 3 ticked
  fireEvent.click(screen.getByLabelText(templates[1].name)); // untick the second
  fireEvent.click(screen.getByLabelText("Domain .my.id"));
  fireEvent.change(screen.getByLabelText("Item portofolio"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Kuota AI per"), { target: { value: "month" } });
  expect(screen.queryByLabelText("Impor CSV siswa")).toBeNull(); // only for Agency/Institution
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await screen.findByText(/Tersimpan/);
  expect(calls[0].p_features).toMatchObject({ templates: [templates[0].id, templates[2].id], cv_templates: null, domain: false, portfolio: 3, ai_per: "month" });
});

test("prices tab adds a package with an id from its name, and hides one after confirming", async () => {
  const calls = [];
  const rpc = async (name, args) => calls.push({ name, args });
  render(<PricesTab rpc={rpc} onSaved={() => {}} rows={plans} />);
  fireEvent.click(screen.getByRole("button", { name: /Tambah paket/ }));
  fireEvent.change(screen.getByLabelText("Nama paket"), { target: { value: "Agensi Besar" } });
  fireEvent.change(screen.getByLabelText("Jenis"), { target: { value: "agency" } });
  fireEvent.change(screen.getByLabelText("Harga (Rp)"), { target: { value: "2900000" } });
  fireEvent.change(screen.getByLabelText("Jumlah situs"), { target: { value: "25" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Tambah paket" }).at(-1));
  expect(await screen.findByText("Paket Agensi Besar ditambahkan.")).toBeInTheDocument();
  expect(calls[0].args).toMatchObject({ p_id: "agensi-besar", p_kind: "agency", p_price: 2900000, p_sites: 25, p_active: true, p_months: 12, p_days: 0 }); // new packages start at 1 year

  fireEvent.click(screen.getAllByRole("button", { name: /Sembunyikan/ })[1]);
  await confirmDialog();
  expect(await screen.findByText("Paket Institusi disembunyikan.")).toBeInTheDocument();
  expect(calls[1].args).toMatchObject({ p_id: "institution", p_kind: "institution", p_sites: 300, p_active: false });
});

test("a run in days, and the trial's length, reach admin_save_plan", async () => {
  const calls = [];
  const rows = [...plans, { id: "trial", kind: "trial", name: "Trial", description: "", price: 0, days: 15, active: true, sort: 0, updated_at: "2026-12-01T00:00:00Z" }];
  render(<PricesTab rpc={async (name, args) => calls.push(args)} onSaved={() => {}} rows={rows} />);
  fireEvent.click(screen.getAllByRole("button", { name: /Ubah/ })[0]); // Pro
  fireEvent.change(screen.getByLabelText("Satuan masa aktif"), { target: { value: "day" } });
  fireEvent.change(screen.getByLabelText("Masa aktif"), { target: { value: "45" } });
  expect(screen.getByText(/Tampil: Rp249\.000 \/ 45 hari/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await screen.findByText(/Tersimpan/);
  expect(calls[0]).toMatchObject({ p_months: 0, p_days: 45 });
  fireEvent.click(screen.getByRole("button", { name: /Atur fitur/ }));
  expect(screen.getByLabelText("Satuan masa aktif")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Lama trial"), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await screen.findByText(/Tersimpan/);
  expect(calls[1]).toMatchObject({ p_id: "trial", p_months: null, p_days: 7, p_featured: false });
});

test("a new package can't reuse the name of an existing one", () => {
  render(<PricesTab rpc={async () => {}} onSaved={() => {}} rows={plans} />);
  fireEvent.click(screen.getByRole("button", { name: /Tambah paket/ }));
  fireEvent.change(screen.getByLabelText("Nama paket"), { target: { value: "Pro" } });
  expect(screen.getByText("Sudah ada paket dengan nama ini.")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Tambah paket" }).at(-1)).toBeDisabled();
});

test("payments tab filters by status and totals what is paid", () => {
  const rows = [
    { order_id: "a", created_at: "2026-12-01", paid_at: "2026-12-01", period: "month", amount: 29000, status: "paid", email: "a@x.id", slug: "a" },
    { order_id: "b", created_at: "2026-12-02", paid_at: null, period: "year", amount: 249000, status: "pending", email: "b@x.id", slug: "b" },
    { order_id: "c", created_at: "2026-12-03", paid_at: null, period: "month", amount: 29000, status: "expired", email: null, slug: null },
  ];
  render(<PaymentsTab rows={rows} />);
  expect(screen.getByText("Rp29.000", { selector: "b" })).toBeInTheDocument();
  expect(screen.getAllByRole("row")).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: "Menunggu" }));
  expect(screen.getAllByRole("row")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Gagal/kedaluwarsa" }));
  expect(screen.getByText("akun dihapus")).toBeInTheDocument();
});

test("payment methods: add a bank account, then delete it after confirming", async () => {
  const saved = [];
  const removed = [];
  const { rerender } = render(<MethodsTab rows={[]} save={async (r) => saved.push(r)} remove={async (id) => removed.push(id)} />);
  expect(screen.getByText(/Belum ada metode manual/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Tambah metode/ }));
  fireEvent.change(screen.getByLabelText("Nama metode"), { target: { value: "Transfer BCA" } });
  fireEvent.change(screen.getByLabelText("Nama bank"), { target: { value: "BCA" } });
  fireEvent.change(screen.getByLabelText("Nomor rekening"), { target: { value: "1234567890" } });
  fireEvent.change(screen.getByLabelText("Nama pemilik rekening"), { target: { value: "PT Carina" } });
  fireEvent.change(screen.getByLabelText("Biaya admin (Rp)"), { target: { value: "2500" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Tambah metode" }).at(-1));
  expect(await screen.findByText("Metode Transfer BCA ditambahkan.")).toBeInTheDocument();
  expect(saved[0]).toMatchObject({ kind: "bank", name: "Transfer BCA", bank_name: "BCA", account_number: "1234567890", account_name: "PT Carina", fee: 2500, active: true });

  rerender(<MethodsTab rows={[{ id: "m1", ...saved[0] }]} save={async () => {}} remove={async (id) => removed.push(id)} />);
  expect(screen.getByText(/BCA · 1234567890 · a.n. PT Carina · biaya Rp2.500/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Hapus/ }));
  await confirmDialog();
  expect(await screen.findByText("Metode Transfer BCA dihapus.")).toBeInTheDocument();
  expect(removed).toEqual(["m1"]);
});

test("a QRIS method needs its image", async () => {
  const save = vi.fn();
  render(<MethodsTab rows={[]} save={save} remove={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: /Tambah metode/ }));
  fireEvent.change(screen.getByLabelText("Jenis"), { target: { value: "qris" } });
  fireEvent.change(screen.getByLabelText("Nama metode"), { target: { value: "QRIS" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Tambah metode" }).at(-1));
  expect(await screen.findByText("Unggah gambar QRIS dulu.")).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
});

test("manual orders with a proof can be approved from the payments tab", async () => {
  const calls = [];
  const onChanged = vi.fn();
  const rows = [
    { order_id: "m", created_at: "2026-12-01", period: "year", plan: "pro", amount: 251500, status: "pending", method: "manual", method_name: "Transfer BCA", proof_path: "s/m.jpg", proof_at: "2026-12-01", email: "a@x.id", slug: "a" },
    { order_id: "o", created_at: "2026-12-01", period: "month", amount: 29000, status: "pending", method: "midtrans", email: "b@x.id", slug: "b" },
  ];
  render(<PaymentsTab rows={rows} rpc={async (n, a) => calls.push({ n, a })} onChanged={onChanged} />);
  fireEvent.click(screen.getByRole("button", { name: /Perlu diperiksa \(1\)/ }));
  expect(screen.getAllByRole("row")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
  await confirmDialog("Setujui");
  await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
  expect(calls[0]).toEqual({ n: "admin_review_payment", a: { p_order: "m", p_ok: true, p_note: "" } });
});


test("the proof opens on the page with its order, and can be approved there", async () => {
  const calls = [];
  const getProofUrl = vi.fn(async (path) => `https://cdn.test/${path}?token=1`);
  const rows = [{ order_id: "m", created_at: "2026-12-01", plan: "pro", amount: 251500, status: "pending", method: "manual", method_name: "Transfer BCA", proof_path: "s/m.jpg", proof_at: "2026-12-01", email: "a@x.id", slug: "a" }];
  render(<PaymentsTab rows={rows} plans={plans} rpc={async (n, a) => calls.push({ n, a })} onChanged={vi.fn()} getProofUrl={getProofUrl} />);
  fireEvent.click(screen.getByRole("button", { name: "Lihat bukti" }));
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByRole("img", { name: "Bukti pembayaran m" })).toHaveAttribute("src", "https://cdn.test/s/m.jpg?token=1");
  expect(getProofUrl).toHaveBeenCalledWith("s/m.jpg");
  expect(within(dialog).getByText("Rp251.500")).toBeInTheDocument();
  expect(within(dialog).getByText("Transfer BCA")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Setujui" }));
  await confirmDialog("Setujui");
  await vi.waitFor(() => expect(calls[0]).toEqual({ n: "admin_review_payment", a: { p_order: "m", p_ok: true, p_note: "" } }));
});

test("a PDF proof is shown in a frame, and a failed link says why", async () => {
  const rows = [
    { order_id: "p", created_at: "2026-12-01", amount: 1, status: "paid", method: "manual", proof_path: "s/p.pdf", proof_at: "2026-12-01" },
    { order_id: "q", created_at: "2026-12-01", amount: 1, status: "paid", method: "manual", proof_path: "s/q.png", proof_at: "2026-12-01" },
  ];
  const getProofUrl = async (path) => { if (path.endsWith(".png")) throw new Error("Object not found"); return "https://cdn.test/p.pdf"; };
  render(<PaymentsTab rows={rows} plans={plans} getProofUrl={getProofUrl} />);
  fireEvent.click(screen.getAllByRole("button", { name: "Lihat bukti" })[0]);
  expect(await screen.findByTitle("Bukti pembayaran p (PDF)")).toHaveAttribute("src", "https://cdn.test/p.pdf");
  expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull(); // already paid: nothing to decide
  fireEvent.click(screen.getAllByRole("button", { name: "Tutup" }).at(-1)); // footer; the header X has the same name
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getAllByRole("button", { name: "Lihat bukti" })[1]);
  expect(await screen.findByText(/Bukti tidak dapat dimuat: Object not found/)).toBeInTheDocument();
});

test("methods tab: switch Midtrans and a manual method on/off, warn when nothing is on", async () => {
  const saved = [];
  const setMidtrans = vi.fn(async () => {});
  const bank = { id: "m1", kind: "bank", name: "Transfer BCA", bank_name: "BCA", account_name: "PT", account_number: "1", fee: 0, active: true, sort: 0 };
  const { rerender } = render(<MethodsTab rows={[bank]} save={async (r) => saved.push(r)} remove={() => {}} midtrans setMidtrans={setMidtrans} />);
  fireEvent.click(screen.getByLabelText("Aktif", { selector: "#pm-midtrans" }));
  expect(await screen.findByText("Midtrans dinonaktifkan.")).toBeInTheDocument();
  expect(setMidtrans).toHaveBeenCalledWith(false);
  fireEvent.click(screen.getByLabelText("Aktif", { selector: "#pm-m1" }));
  expect(await screen.findByText("Transfer BCA dinonaktifkan.")).toBeInTheDocument();
  expect(saved[0]).toMatchObject({ id: "m1", active: false });
  expect(screen.queryByRole("alert")).toBeNull();
  rerender(<MethodsTab rows={[{ ...bank, active: false }]} save={async () => {}} remove={() => {}} midtrans={false} setMidtrans={setMidtrans} />);
  expect(screen.getByRole("alert")).toHaveTextContent("pengguna tidak bisa membeli paket");
});

test("users tab: admin makes a tester, gives a tester a free package; the admin role has no switch", async () => {
  const calls = [];
  const rpc = async (name, args) => calls.push({ name, args });
  const onChanged = vi.fn();
  const rows = [
    { user_id: "u1", email: "andi@contoh.com", role: "", sites: 1, paid_sites: 0, paid_total: 0 },
    { user_id: "u2", email: "tes@contoh.com", role: "tester", package: "trial", sites: 1, paid_sites: 0, paid_total: 0 },
    { user_id: "u3", email: "op@contoh.com", role: "operator", sites: 0, paid_sites: 0, paid_total: 0 },
  ];
  render(<UsersTab rows={rows} rpc={rpc} plans={plans} onChanged={onChanged} onSearch={() => {}} />);
  expect(screen.getByText("Admin")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /Jadikan/ })).toHaveLength(2); // none for the admin
  fireEvent.click(screen.getByRole("button", { name: "Jadikan penguji" }));
  await confirmDialog();
  await vi.waitFor(() => expect(calls).toContainEqual({ name: "admin_set_role", args: { p_user: "u1", p_role: "tester" } }));
  fireEvent.change(screen.getByLabelText("Paket penguji tes@contoh.com"), { target: { value: "institution" } });
  await vi.waitFor(() => expect(calls).toContainEqual({ name: "admin_grant_package", args: { p_user: "u2", p_plan: "institution" } }));
  fireEvent.change(screen.getByLabelText("Paket penguji tes@contoh.com"), { target: { value: "" } });
  await vi.waitFor(() => expect(calls).toContainEqual({ name: "admin_grant_package", args: { p_user: "u2", p_plan: null } }));
  expect(onChanged).toHaveBeenCalled();
});

test("features tab moves a feature from testers to everyone", async () => {
  const calls = [];
  const rpc = async (name, args) => calls.push({ name, args });
  render(<FlagsTab rows={[{ key: "x-beta", name: "Fitur X", description: "", status: "testers" }]} rpc={rpc} onChanged={async () => {}} />);
  expect(screen.getByRole("button", { name: "Penguji saja" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Semua pengguna" }));
  await confirmDialog();
  await vi.waitFor(() => expect(calls).toEqual([{ name: "admin_set_flag", args: { p_key: "x-beta", p_status: "all" } }]));
});

test("AI tab: shows what is in use, saves only a change, and tests the unsaved choice", async () => {
  const save = vi.fn(async () => {});
  aiAssist.mockResolvedValueOnce({ provider: "gemini", model: "gemini-4-neon", ms: 1234 }).mockRejectedValueOnce(new Error("Model AI tidak ditemukan. Detail: 404"));
  render(<AiTab value={{ provider: "claude", model: null }} save={save} />);
  expect(screen.getByText("claude-opus-5-5", { selector: "code" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Simpan" })).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Gemini (Google)"));
  expect(screen.getByLabelText("Model")).toHaveAttribute("placeholder", "gemini-3.6-flash");
  fireEvent.change(screen.getByLabelText("Model"), { target: { value: " Gemini-4-Neon " } });
  expect(screen.getByText("Belum disimpan")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Uji koneksi/ }));
  expect(await screen.findByRole("status")).toHaveTextContent("Berhasil: Gemini (Google) (gemini-4-neon) menjawab dalam 1,2 detik. Klik Simpan untuk memakainya.");
  expect(aiAssist).toHaveBeenCalledWith("test", { provider: "gemini", model: "gemini-4-neon" });
  fireEvent.click(screen.getByRole("button", { name: /Uji koneksi/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Detail: 404");
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await screen.findByText(/Pengaturan AI disimpan/);
  expect(save).toHaveBeenCalledWith("gemini", "gemini-4-neon");
});

test("business metrics: rates against their targets, small samples not judged, per-site figures over live sites", () => {
  const m = { new_sites_30d: 20, activated_30d: 9, trial_ended_90d: 50, converted_90d: 3, churned_30d: 1, pro: 39,
    paid_orders_30d: 4, revenue_30d: 300000, published: 30, live_sites: 10, cv_clicks_30d: 25, ai_requests_30d: 7 };
  render(<BusinessMetrics m={m} />);
  const tile = (name) => screen.getByText(name, { selector: "span" }).closest(".stat-tile");
  expect(tile("Aktivasi")).toHaveTextContent("45%");
  expect(tile("Aktivasi")).toHaveTextContent("Sesuai target");
  expect(tile("Konversi Trial")).toHaveTextContent("6%"); // 3 of 50
  expect(tile("Konversi Trial")).toHaveTextContent("Di atas target");
  expect(tile("Churn bulanan")).toHaveTextContent("2,5%"); // 1 of (1 + 39)
  expect(tile("Rata-rata pembayaran")).toHaveTextContent("Rp75.000");
  expect(tile("Unduhan CV per situs")).toHaveTextContent("2,5"); // 25 over 10 live sites, not 30 ever published
  expect(tile("AI per situs")).toHaveTextContent("0,7");
});

test("business metrics: no data and a sample under the minimum get a neutral badge, not a verdict", () => {
  render(<BusinessMetrics m={{ new_sites_30d: 0, activated_30d: 0, trial_ended_90d: 3, converted_90d: 0, churned_30d: 0, pro: 0, live_sites: 0 }} />);
  const tile = (name) => screen.getByText(name, { selector: "span" }).closest(".stat-tile");
  expect(tile("Aktivasi")).toHaveTextContent("–");
  expect(tile("Aktivasi")).toHaveTextContent("Belum ada data");
  expect(tile("Konversi Trial")).toHaveTextContent("0%");
  expect(tile("Konversi Trial")).toHaveTextContent("Data masih sedikit"); // 3 ended trials: too few to say "below target"
  expect(tile("AI per situs")).toHaveTextContent("–");
});

test("FeedbackTab: feedback and errors apart; copies of one error grouped and closed together", async () => {
  const at = "2026-12-27T08:00:00.000Z";
  const rows = [
    { id: 1, kind: "feedback", page: "Profil", message: "Tolong tambah kolom NIP", detail: "UA", email: "a@contoh.com", slug: "andi", created_at: at },
    { id: 2, kind: "error", page: "/users", message: "x is undefined", detail: "stack", email: "a@contoh.com", slug: "andi", created_at: at },
    { id: 3, kind: "error", page: "/users", message: "x is undefined", detail: "stack", email: "b@contoh.com", slug: "budi", created_at: at },
  ];
  const calls = [];
  const onChanged = vi.fn();
  render(<FeedbackTab rows={rows} rpc={async (n, a) => calls.push({ n, a })} onChanged={onChanged} />);
  expect(screen.getByText("Tolong tambah kolom NIP")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Balas lewat email/ }).getAttribute("href")).toMatch(/^mailto:a@contoh\.com\?subject=/);
  expect(screen.queryByText("x is undefined")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Error browser (2)" }));
  expect(screen.getAllByText("x is undefined")).toHaveLength(1);
  expect(screen.getByText("2× · 2 pengguna")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Tandai selesai \(2\)/ }));
  await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
  expect(calls).toEqual([{ n: "admin_resolve_feedback", a: { p_ids: [2, 3] } }]);
});
