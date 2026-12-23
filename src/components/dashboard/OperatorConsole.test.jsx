import { fireEvent, render, screen } from "@testing-library/react";
import { PaymentsTab, PricesTab } from "./OperatorConsole";

vi.mock("../../lib/supabase", () => ({ supabase: null }));

test("price form sends name, description and prices; Institution has no monthly price", async () => {
  const calls = [];
  const rpc = async (name, args) => calls.push({ name, args });
  const onSaved = vi.fn();
  render(
    <PricesTab
      rpc={rpc}
      onSaved={onSaved}
      rows={[
        { id: "pro", name: "Pro", description: "x", price_month: 29000, price_year: 249000, updated_at: "2026-12-01T00:00:00Z" },
        { id: "institution", name: "Institusi", description: "", price_month: null, price_year: 2500000, updated_at: "2026-12-01T00:00:00Z" },
      ]}
    />,
  );
  expect(screen.getAllByLabelText("Harga per bulan (Rp)")).toHaveLength(1);
  fireEvent.change(screen.getAllByLabelText("Nama paket")[0], { target: { value: "Premium" } });
  fireEvent.change(screen.getAllByLabelText("Harga per bulan (Rp)")[0], { target: { value: "39000" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Simpan" })[0]);
  expect(await screen.findByText(/Tersimpan/)).toBeInTheDocument();
  expect(calls[0]).toEqual({ name: "admin_set_plan", args: { p_id: "pro", p_name: "Premium", p_description: "x", p_month: 39000, p_year: 249000 } });
  expect(onSaved).toHaveBeenCalled();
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
