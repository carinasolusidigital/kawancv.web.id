import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("../lib/edition", () => ({ isSaas: true, ROOT_DOMAIN: "kawancv.web.id" }));

let mySite = null;
const inserted = [];
let draft = null;
const rpcs = [];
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
        mySite = { id: "site-1", owner_id: "user-1", slug: row.slug, plan: "free", pro_until: null, trial_used_at: null, published_at: null, updated_at: "2026-01-01T00:00:00Z" };
        return { select: () => ({ single: () => ok({ id: "site-1" }) }) };
      },
    };
    return q;
  };
  const anyQuery = () => {
    const q = new Proxy({}, { get: (_, p) => (p === "then" ? (res) => res({ data: [], count: 0, error: null }) : () => q) });
    return q;
  };
  return {
    supabase: {
      from: (t) => (t === "sites" ? sitesQuery() : anyQuery()),
      rpc: (name, args) => {
        rpcs.push(name);
        if (name === "cvcms_saas_version") return ok(10);
        if (name === "publish_site") return ok("2026-01-02T00:00:00Z");
        if (name === "start_trial") {
          mySite = { ...mySite, plan: "pro", pro_until: new Date(Date.now() + 14 * 864e5).toISOString(), trial_used_at: new Date().toISOString() };
          return ok(mySite.pro_until);
        }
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
  expect(screen.getByText(".kawancv.web.id")).toBeInTheDocument();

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
  expect(screen.getByRole("link", { name: /andipratama\.kawancv\.web\.id/ })).toHaveAttribute("href", "https://andipratama.kawancv.web.id");
  expect(screen.getByRole("button", { name: /Terbitkan/ })).toBeDisabled(); // just published, nothing new

  // Free plan: Pro templates are marked, the domain needs Pro.
  fireEvent.click(screen.getAllByRole("button", { name: /^Template/ })[0]);
  expect((await screen.findAllByText("Pro")).length).toBe(16); // 22 templates, 6 free
  fireEvent.click(screen.getAllByRole("button", { name: /^Domain/ })[0]); // sidebar (Overview also has a shortcut)
  expect(await screen.findByRole("heading", { name: "Alamat gratis" })).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "andipratama.kawancv.web.id" }).length).toBeGreaterThan(0);
  expect(screen.getByText("Domain sendiri khusus Pro")).toBeInTheDocument();

  // Plan menu: start the one-time trial -> Pro
  fireEvent.click(screen.getByRole("button", { name: "Lihat paket" }));
  expect(await screen.findByRole("heading", { name: "Paket Anda" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Mulai masa coba" }));
  expect(await screen.findByText(/Masa coba sampai/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Mulai masa coba" })).toBeNull();
  expect(rpcs).toContain("start_trial");

  // Now on Pro: the domain connect form
  fireEvent.click(screen.getAllByRole("button", { name: /^Domain/ })[0]);
  await screen.findByRole("heading", { name: "Alamat gratis" });
  const domain = screen.getByLabelText("Domain sendiri");
  fireEvent.change(domain, { target: { value: "andi.kawancv.web.id" } });
  expect(screen.getByRole("button", { name: /Hubungkan/ })).toBeDisabled();
  fireEvent.change(domain, { target: { value: "andipratama.com" } });
  expect(screen.getByRole("button", { name: /Hubungkan/ })).toBeEnabled();

  // Account menu: delete needs the slug typed exactly.
  fireEvent.click(screen.getAllByRole("button", { name: /^Akun/ })[0]);
  const del = await screen.findByRole("button", { name: /Hapus akun permanen/ });
  expect(del).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/untuk mengonfirmasi/), { target: { value: "andipratama" } });
  expect(del).toBeEnabled();
});
