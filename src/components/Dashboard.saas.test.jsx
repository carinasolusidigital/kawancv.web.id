import { fireEvent, render, screen } from "@testing-library/react";
import templates from "../data/templates";

vi.mock("../lib/edition", () => ({ isSaas: true, ROOT_DOMAIN: "kawancv.web.id", DASHBOARD: "/users" }));

let mySite = null;
const inserted = [];
let draft = null;
const rpcs = [];
const feedbackRows = [];
let feedbackError = null;
vi.mock("../lib/supabase", () => {
  const ok = (data) => Promise.resolve({ data, error: null });
  const sitesQuery = () => {
    const q = {
      select: () => q,
      abortSignal: () => q,
      limit: () => q,
      order: () => q,
      then: (res, rej) => ok(mySite ? [mySite] : []).then(res, rej), // getMySite's list
      eq: () => q,
      maybeSingle: () => ok(mySite),
      single: () => ok({ draft: draft || {}, updated_at: "2026-01-02T00:00:00Z" }),
      update: (row) => {
        draft = row.draft;
        return q;
      },
      insert: (row) => {
        inserted.push(row);
        mySite = { id: "site-1", owner_id: "user-1", slug: row.slug, plan: "free", pro_until: null, trial_used_at: null, trial_until: new Date(Date.now() + 30 * 864e5).toISOString(), published_at: null, updated_at: "2026-01-01T00:00:00Z" };
        return { select: () => ({ single: () => ok({ id: "site-1" }) }) };
      },
    };
    return q;
  };
  const anyQuery = () => {
    const q = new Proxy({}, { get: (_, p) => (p === "then" ? (res, rej) => ok([]).then(() => ({ data: [], count: 0, error: null })).then(res, rej) : () => q) });
    return q;
  };
  return {
    supabase: {
      from: (t) => (t === "sites" ? sitesQuery() : t === "app_feedback" ? { insert: (row) => (feedbackRows.push(row), Promise.resolve({ error: feedbackError })) } : anyQuery()),
      rpc: (name, args) => {
        rpcs.push(name);
        if (name === "cvcms_saas_version") return ok(44);
        if (name === "publish_site") return ok("2026-01-02T00:00:00Z");
        return ok(null);
      },
      auth: {
        getSession: () => ok({ session: { user: { id: "user-1", email: "andi@contoh.com" } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: () => ok(null),
      },
    },
  };
});

const { default: Dashboard } = await import("./Dashboard");

test("new SaaS user: address, template, profile, published, then the editor", async () => {
  window.scrollTo = vi.fn();
  render(<Dashboard />);
  expect(await screen.findByRole("heading", { name: "Pilih alamat situs Anda" })).toBeInTheDocument();
  expect(screen.getByText("kawancv.web.id/")).toBeInTheDocument();

  const input = screen.getByPlaceholderText("nama-anda");
  fireEvent.change(input, { target: { value: "Andi Pratama!" } });
  expect(input).toHaveValue("andipratama"); // typed characters are cleaned as you type
  fireEvent.click(screen.getByRole("button", { name: /Buat situs/ }));

  // Onboarding step 2: template by profession
  expect(await screen.findByRole("heading", { name: "Apa profesi Anda?" })).toBeInTheDocument();
  expect(inserted).toEqual([{ slug: "andipratama" }]);
  const next = screen.getByRole("button", { name: /Lanjut/ });
  expect(next).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /Layanan & Pendidikan/ }));
  fireEvent.click(screen.getByRole("button", { name: /Pendidikan|Guru/, pressed: false }));
  fireEvent.click(next);

  // Step 3: name, role, contact email (prefilled from the account)
  expect(await screen.findByRole("heading", { name: "Perkenalkan diri Anda" })).toBeInTheDocument();
  const publish = screen.getByRole("button", { name: /Terbitkan situs saya/ });
  expect(publish).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Nama lengkap"), { target: { value: "Andi Pratama" } });
  fireEvent.change(screen.getByLabelText("Profesi / jabatan"), { target: { value: "Guru Matematika" } });
  expect(screen.getByLabelText("Email kontak (tampil di situs)")).toHaveValue("andi@contoh.com");
  fireEvent.click(publish);

  expect(await screen.findByText("Sudah terbit")).toBeInTheDocument();
  expect(rpcs).toContain("publish_site");
  expect(draft.template).toBe("education");
  expect(draft.profile).toMatchObject({ name: "Andi Pratama", role: "Guru Matematika", roles: ["Guru Matematika"] });
  expect(draft.contact.email).toBe("andi@contoh.com");
  expect(draft.experience).toEqual([]); // no demo placeholders go live
  expect(screen.getByRole("link", { name: /kawancv\.web\.id\/andipratama/ })).toHaveAttribute("href", "https://kawancv.web.id/andipratama");
  expect(screen.getByRole("button", { name: /Terbitkan/ })).toBeDisabled(); // just published, nothing new

  // Trial: templates outside the package are marked, the domain needs a paid package.
  fireEvent.click(screen.getAllByRole("button", { name: /^Templat/ })[0]);
  expect((await screen.findAllByText("Paket lain")).length).toBe(templates.length - 6); // 6 in the trial
  fireEvent.click(screen.getAllByRole("button", { name: /^Domain/ })[0]); // sidebar (Overview also has a shortcut)
  expect(await screen.findByRole("heading", { name: "Alamat situs" })).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "kawancv.web.id/andipratama" }).length).toBeGreaterThan(0);
  expect(screen.getByText("Domain .my.id khusus Pro")).toBeInTheDocument();

  // Plan menu: the 30-day trial is running; there is no separate Pro trial to start.
  fireEvent.click(screen.getByRole("button", { name: "Lihat paket" }));
  expect(await screen.findByRole("heading", { name: "Paket Anda" })).toBeInTheDocument();
  expect(screen.getByText(/Trial tampil publik sampai/)).toBeInTheDocument();
  expect(screen.queryByText(/Trial berakhir/)).toBeNull();

  // Account menu: delete needs the slug typed exactly.
  fireEvent.click(screen.getAllByRole("button", { name: /^Akun/ })[0]);
  const del = await screen.findByRole("button", { name: /Hapus akun permanen/ });
  expect(del).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/untuk mengonfirmasi/), { target: { value: "andipratama" } });
  expect(del).toBeEnabled();
});

test("trial over: the dashboard says the site is offline; on Pro the domain form works", async () => {
  window.scrollTo = vi.fn();
  draft = { template: "developer", profile: { name: "Andi" } };
  mySite = { id: "site-1", owner_id: "user-1", slug: "andipratama", plan: "free", pro_until: null, trial_until: "2026-01-01T00:00:00Z",
    status: "active", published_at: "2026-01-02T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" };
  const { unmount } = render(<Dashboard />);
  expect(await screen.findByText(/Belum tampil publik/)).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("button", { name: /^Paket/ })[0]);
  expect(await screen.findByText(/Trial berakhir/)).toBeInTheDocument();
  unmount();

  mySite = { ...mySite, plan: "pro", pro_until: new Date(Date.now() + 30 * 864e5).toISOString() };
  render(<Dashboard />);
  fireEvent.click((await screen.findAllByRole("button", { name: /^Domain/ }))[0]);
  await screen.findByRole("heading", { name: "Alamat situs" });
  // Pro includes a free .my.id domain: asked for by email (registered by hand)
  expect(await screen.findByRole("button", { name: "Minta domain" })).toHaveAttribute("href", expect.stringContaining("mailto:halo@"));
  expect(screen.getByText(/andipratama\.my\.id/)).toBeInTheDocument();
  const domain = screen.getByLabelText("Domain .my.id");
  fireEvent.change(domain, { target: { value: "andi.kawancv.web.id" } });
  expect(screen.getByRole("button", { name: /Hubungkan/ })).toBeDisabled();
  fireEvent.change(domain, { target: { value: "andipratama.com" } });
  expect(screen.getByRole("button", { name: /Hubungkan/ })).toBeDisabled(); // v29: .my.id only
  fireEvent.change(domain, { target: { value: "andipratama.my.id" } });
  expect(screen.getByRole("button", { name: /Hubungkan/ })).toBeEnabled();
});

test("Kirim masukan: empty can't be sent; a failed send reopens the dialog with the text kept", async () => {
  window.scrollTo = vi.fn();
  render(<Dashboard />); // the site from the test above: straight to the editor
  fireEvent.click(await screen.findByRole("button", { name: /Kirim masukan/ }));
  const box = await screen.findByRole("textbox", { name: /Ceritakan kendala/ });
  expect(screen.getByRole("button", { name: "Kirim" })).toBeDisabled();
  feedbackError = { hint: "rate_limit" };
  fireEvent.change(box, { target: { value: "Pratinjau tidak muncul di HP" } });
  expect(screen.getByText("28/2000")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
  const again = await screen.findByRole("button", { name: "Kirim ulang" });
  expect(screen.getByText(/Terlalu banyak kiriman/)).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: /Ceritakan kendala/ })).toHaveValue("Pratinjau tidak muncul di HP");
  feedbackError = null;
  fireEvent.click(again);
  expect(await screen.findByText("Terima kasih, masukan Anda terkirim.")).toBeInTheDocument();
  expect(feedbackRows).toHaveLength(2);
  expect(feedbackRows[1]).toMatchObject({ kind: "feedback", message: "Pratinjau tidak muncul di HP", site_id: "site-1" });
});
