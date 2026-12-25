import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../lib/edition", () => ({ isSaas: true, ROOT_DOMAIN: "kawancv.web.id", DASHBOARD: "/users" }));

const calls = [];
let rpcError = null;
vi.mock("../lib/supabase", () => {
  const ok = (data) => Promise.resolve({ data, error: null });
  return {
    supabase: {
      from: (t) => ({ insert: (row) => (calls.push({ t, row }), ok(null)), select: () => { const q = Object.assign(ok([]), { order: () => q, maybeSingle: () => ok(null) }); return q; } }),
      rpc: (name) => (calls.push({ rpc: name }), rpcError ? Promise.resolve({ data: null, error: rpcError }) : ok([])),
      auth: {
        signInWithOtp: (args) => (calls.push({ otp: args }), ok({})),
        signOut: () => ok(null),
      },
    },
  };
});

const { default: Landing } = await import("./Landing");
const { default: Legal } = await import("./Legal");
const { Login } = await import("./dashboard/Auth");
const { default: SiteBadge } = await import("./SiteBadge");
const { default: Operator } = await import("./dashboard/Operator");

test("landing sends sign-ups to the dashboard and links the legal pages", () => {
  render(<Landing />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("siap tayang dalam 5 menit");
  // jsdom host is localhost, so the dashboard stays on this origin
  expect(screen.getAllByRole("link", { name: /^Daftar$|Mulai sekarang|Mulai dengan/ }).every((a) => a.getAttribute("href") === "/users?daftar=1")).toBe(true);
  expect(screen.getByRole("link", { name: "Kebijakan Privasi" })).toHaveAttribute("href", "/privasi");
});

test("legal pages render terms and privacy", () => {
  const { unmount } = render(<Legal page="syarat" />);
  expect(screen.getByRole("heading", { level: 1, name: "Syarat & Ketentuan" })).toBeInTheDocument();
  // v32: the trial length and package runs come from the catalog (here the defaults), not fixed text.
  expect(screen.getByText(/satu Trial 15 hari/)).toHaveTextContent("Masa aktif sejak pembayaran: Starter 3 bulan, Lite 6 bulan, Pro 1 tahun;");
  unmount();
  render(<Legal page="privasi" />);
  expect(screen.getByRole("heading", { level: 1, name: "Kebijakan Privasi" })).toBeInTheDocument();
  expect(screen.getAllByText(/UU PDP/).length).toBeGreaterThan(0);
});

test("login: ?daftar opens sign-up with consent; magic link; no Google", async () => {
  window.history.replaceState(null, "", "/users?daftar=1");
  const { unmount } = render(<Login allowSignup />);
  expect(screen.getByRole("heading", { name: "Buat akun gratis" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Syarat & Ketentuan" })).toBeInTheDocument();
  expect(screen.queryByText(/Google/)).toBeNull();
  unmount();

  window.history.replaceState(null, "", "/admin");
  render(<Login allowSignup />);
  fireEvent.click(screen.getByRole("button", { name: /tautan masuk/ }));
  expect(screen.getByText("Isi email Anda dulu.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "andi@contoh.com" } });
  fireEvent.click(screen.getByRole("button", { name: /tautan masuk/ }));
  expect(await screen.findByRole("heading", { name: "Periksa email Anda" })).toBeInTheDocument();
  expect(calls.find((c) => c.otp).otp.email).toBe("andi@contoh.com");
});

test("report form sends the visitor's report for this site", async () => {
  render(<SiteBadge />);
  fireEvent.click(screen.getByRole("button", { name: "Laporkan situs ini" }));
  fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "phishing" } });
  fireEvent.click(screen.getByRole("button", { name: "Kirim laporan" }));
  // No site loaded in this test, so submitReport refuses before any request.
  expect(await screen.findByText("Situs tidak dikenal.")).toBeInTheDocument();
  expect(calls.some((c) => c.t === "site_reports")).toBe(false);
});

test("operator panel tells non-operators no", async () => {
  rpcError = { code: "42501", message: "Khusus operator." };
  render(<Operator />);
  expect(await screen.findByText(/bukan operator/)).toBeInTheDocument();
  await waitFor(() => expect(calls.some((c) => c.rpc === "admin_sites")).toBe(true));
});

test("admin panel opens the tab named in the URL hash and keeps it in the hash", async () => {
  rpcError = null;
  window.history.replaceState(null, "", "/admin#reports");
  window.scrollTo = () => {};
  render(<Operator />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Laporan");
  expect(await screen.findByText("Tidak ada laporan terbuka.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Pengguna" }));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Pengguna");
  expect(window.location.hash).toBe("#users");
  window.history.replaceState(null, "", "/");
});

test("white-label footer shows the agency instead of KawanCV, and links only to https", () => {
  const { unmount } = render(<SiteBadge brand={{ name: "Career Center", url: "https://karier.kampus.ac.id" }} />);
  expect(screen.getByRole("link", { name: /Dikelola oleh Career Center/ })).toHaveAttribute("href", "https://karier.kampus.ac.id");
  expect(screen.queryByText(/KawanCV/)).toBeNull();
  unmount();
  render(<SiteBadge brand={{ name: "Agensi X", url: "javascript:alert(1)" }} />);
  expect(screen.getByText(/Dikelola oleh/)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Agensi X/ })).toBeNull();
});
