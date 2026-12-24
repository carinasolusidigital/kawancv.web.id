import { render, screen, within } from "@testing-library/react";
import BillingSettings from "./BillingSettings";
import { catalogFrom } from "../../lib/plans";

vi.mock("../../lib/supabase", () => ({ supabase: null }));
// v24: a 12-month Pro with half a year left: about Rp124.500 of credit toward another package.
const site = { id: "s1", slug: "andi", plan: "pro", package: "pro", pro_until: new Date(Date.now() + 182 * 864e5).toISOString(), credit: 124500, lifetime: false };
vi.mock("../../lib/content", () => ({
  currentSite: () => site,
  planCatalog: async () => catalogFrom(),
  listPayments: async () => [],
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
