import { fireEvent, render, screen, within } from "@testing-library/react";
import BillingSettings from "./BillingSettings";
import { catalogFrom } from "../../lib/plans";

vi.mock("../../lib/supabase", () => ({ supabase: null }));
// v24: a 12-month Pro with half a year left: about Rp124.500 of credit toward another package.
const site = { id: "s1", slug: "andi", plan: "pro", package: "pro", pro_until: new Date(Date.now() + 182 * 864e5).toISOString(), credit: 124500, lifetime: false };
let payments = [];
const cancelled = [];
vi.mock("../../lib/content", () => ({
  currentSite: () => site,
  planCatalog: async () => catalogFrom(),
  listPayments: async () => payments,
  cancelManualOrder: async (id) => {
    cancelled.push(id);
    payments = payments.map((p) => (p.order_id === id ? { ...p, status: "expired", note: "Dibatalkan oleh pemilik." } : p));
  },
  getAgency: async () => null,
  paymentMethods: async () => [],
  midtransEnabled: async () => true,
  shownTemplateCount: () => 26,
  checkout: async () => ({}),
}));

test("a timed Pro: the renewal pays in full, another package pays minus the unused part", async () => {
  render(<BillingSettings notify={() => {}} onChange={() => {}} />);
  const renew = (await screen.findByRole("button", { name: "Perpanjang paket ini" })).closest(".pkg-card");
  expect(within(renew).getByText("Rp100.000")).toBeInTheDocument();
  expect(within(renew).queryByRole("deletion")).toBeNull();
  const agency = screen.getAllByRole("button", { name: "Naik ke paket ini" })[0].closest(".pkg-card");
  expect(within(agency).getByText("Rp1.365.500")).toBeInTheDocument(); // 1.490.000 - 124.500
  expect(screen.getByText(/sisa masa aktif paket Pro\). Paket baru aktif mulai hari pembayaran/)).toBeInTheDocument();
});

test("v33: a held payment says it waits for the admin, and an unpaid manual order can be cancelled", async () => {
  payments = [
    { order_id: "kcv-held", plan: "pro", period: "once", amount: 50000, status: "paid", held: true, method: "midtrans", created_at: "2026-12-20T00:00:00Z", paid_at: "2026-12-20T01:00:00Z",
      note: "Perlu ditinjau admin: paket situs sudah berubah sebelum pesanan selisih harga ini dibayar." },
    { order_id: "kcv-wait", plan: "pro", period: "once", amount: 100000, status: "pending", method: "manual", created_at: "2026-12-21T00:00:00Z" },
  ];
  render(<BillingSettings notify={() => {}} onChange={() => {}} />);
  expect(await screen.findByText("Dibayar, ditinjau admin")).toBeInTheDocument();
  expect(screen.getByText(/Perlu ditinjau admin/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Batalkan/ }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Batalkan pesanan" }));
  expect(await screen.findByText("Dibatalkan oleh pemilik.")).toBeInTheDocument();
  expect(cancelled).toEqual(["kcv-wait"]);
  expect(screen.queryByRole("button", { name: /Unggah bukti/ })).toBeNull();
});
