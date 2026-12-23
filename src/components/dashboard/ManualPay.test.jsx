import { fireEvent, render, screen } from "@testing-library/react";

const calls = [];
vi.mock("../../lib/content", () => ({
  createManualOrder: async (...a) => (calls.push(["order", ...a]), { order_id: "kcv-1", amount: 251500 }),
  submitPaymentProof: async (...a) => calls.push(["proof", a[0], a[1].name]),
}));
const { default: PayModal } = await import("./ManualPay");
URL.createObjectURL = () => "blob:bukti"; // jsdom has no object URLs
URL.revokeObjectURL = () => {};

const bca = { id: "m1", kind: "bank", name: "Transfer BCA", bank_name: "BCA", account_name: "PT Carina", account_number: "123 456 7890", fee: 2500, logo_url: null };

test("manual payment: pick a method, see where to pay with the fee, send the proof", async () => {
  const onDone = vi.fn();
  const onMidtrans = vi.fn();
  render(<PayModal pay={{ plan: "pro", price: 249000, label: "Pro" }} methods={[bca]} onMidtrans={onMidtrans} onClose={() => {}} onDone={onDone} />);
  expect(screen.getByText("Rp251.500")).toBeInTheDocument(); // price + fee shown before choosing
  fireEvent.click(screen.getByRole("button", { name: /Transfer BCA/ }));
  expect(await screen.findByText("123 456 7890")).toBeInTheDocument();
  expect(screen.getByText("PT Carina")).toBeInTheDocument();
  expect(calls[0]).toEqual(["order", "pro", "m1"]);
  expect(screen.queryByLabelText("Bukti pembayaran")).toBeNull(); // the upload is its own step
  fireEvent.click(screen.getByRole("button", { name: /Sudah bayar, unggah bukti/ }));
  expect(screen.getByRole("button", { name: /Kirim bukti/ })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Bukti pembayaran"), { target: { files: [new File([new Uint8Array(5 * 1048576 + 1)], "besar.jpg", { type: "image/jpeg" })] } });
  expect(screen.getByRole("alert")).toHaveTextContent("maksimal 5 MB");
  expect(screen.getByRole("button", { name: /Kirim bukti/ })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Bukti pembayaran"), { target: { files: [new File(["x"], "bukti.jpg", { type: "image/jpeg" })] } });
  expect(screen.getByRole("button", { name: /Kirim bukti/ })).toBeEnabled();
  expect(screen.getByAltText("Pratinjau bukti")).toHaveAttribute("src", "blob:bukti");
  fireEvent.submit(screen.getByRole("button", { name: /Kirim bukti/ }).closest("form"));
  await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(calls[1]).toEqual(["proof", "kcv-1", "bukti.jpg"]);
  expect(onMidtrans).not.toHaveBeenCalled();
});

test("from the payment history, Unggah bukti opens the upload step and can go back to how to pay", () => {
  const order = { order_id: "kcv-9", amount: 251500, fee: 2500, method_id: "m1", method_name: "Transfer BCA" };
  render(<PayModal pay={{ order, upload: true }} methods={[bca]} onMidtrans={() => {}} onClose={() => {}} onDone={() => {}} />);
  expect(screen.getByLabelText("Bukti pembayaran")).toBeInTheDocument();
  expect(screen.getByText("Unggah bukti").closest("li")).toHaveAttribute("aria-current", "step");
  fireEvent.click(screen.getByRole("button", { name: /Lihat cara bayar/ }));
  expect(screen.getByText("123 456 7890")).toBeInTheDocument();
});

test("with Midtrans switched off, only the manual methods are offered", () => {
  render(<PayModal pay={{ plan: "pro", price: 249000, label: "Pro" }} methods={[bca]} midtrans={false} onMidtrans={() => {}} onClose={() => {}} onDone={() => {}} />);
  expect(screen.queryByText("Bayar otomatis")).toBeNull();
  expect(screen.getByRole("button", { name: /Transfer BCA/ })).toBeInTheDocument();
});
