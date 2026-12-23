import { fireEvent, render, screen } from "@testing-library/react";

const calls = [];
vi.mock("../../lib/content", () => ({
  createManualOrder: async (...a) => (calls.push(["order", ...a]), { order_id: "kcv-1", amount: 251500 }),
  submitPaymentProof: async (...a) => calls.push(["proof", a[0], a[1].name]),
}));
const { default: PayModal } = await import("./ManualPay");

const bca = { id: "m1", kind: "bank", name: "Transfer BCA", bank_name: "BCA", account_name: "PT Carina", account_number: "123 456 7890", fee: 2500, logo_url: null };

test("manual payment: pick a method, see where to pay with the fee, send the proof", async () => {
  const onDone = vi.fn();
  const onMidtrans = vi.fn();
  render(<PayModal pay={{ plan: "pro", dur: "year", price: 249000, label: "Pro 1 tahun" }} methods={[bca]} onMidtrans={onMidtrans} onClose={() => {}} onDone={onDone} />);
  expect(screen.getByText("Rp251.500")).toBeInTheDocument(); // price + fee shown before choosing
  fireEvent.click(screen.getByRole("button", { name: /Transfer BCA/ }));
  expect(await screen.findByText("123 456 7890")).toBeInTheDocument();
  expect(screen.getByText("PT Carina")).toBeInTheDocument();
  expect(calls[0]).toEqual(["order", "pro", "year", "m1"]);
  expect(screen.getByRole("button", { name: /Kirim bukti/ })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Bukti pembayaran"), { target: { files: [new File(["x"], "bukti.jpg", { type: "image/jpeg" })] } });
  expect(screen.getByRole("button", { name: /Kirim bukti/ })).toBeEnabled();
  fireEvent.submit(screen.getByRole("button", { name: /Kirim bukti/ }).closest("form"));
  await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(calls[1]).toEqual(["proof", "kcv-1", "bukti.jpg"]);
  expect(onMidtrans).not.toHaveBeenCalled();
});
