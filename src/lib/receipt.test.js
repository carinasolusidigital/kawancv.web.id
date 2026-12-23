import { receiptHtml } from "./receipt";

test("receipt shows the order and escapes user-controlled text", () => {
  const html = receiptHtml(
    { order_id: "kcv-1", period: "agency-year", amount: 1490000, paid_at: "2026-12-01T03:00:00Z" },
    { email: "a@x.id", site: "<script>x</script>.kawancv.web.id" },
  );
  expect(html).toContain("kcv-1");
  expect(html).toContain("Agensi 1 tahun");
  expect(html).toContain("Rp1.490.000");
  expect(html).toContain("1 Desember 2026");
  expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
  expect(html).not.toContain("<script>x");
});

test("receipt names how it was paid", () => {
  expect(receiptHtml({ order_id: "kcv-2", period: "once", amount: 1000, method: "manual" })).toContain("transfer manual, dikonfirmasi admin");
  expect(receiptHtml({ order_id: "kcv-3", period: "once", amount: 1000 })).toContain("melalui Midtrans");
});
