// Printable payment receipt (kuitansi) for a paid order: proof of payment, not a tax invoice.
import { catalogFrom, paymentLabel, rupiah } from "./plans.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const day = (d) => new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

export function receiptHtml(p, { email = "", site = "", plans = catalogFrom() } = {}) {
  const row = (k, v) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`;
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Kuitansi ${esc(p.order_id)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 20px;color:#222}h1{font-size:22px;margin:0}
table{width:100%;border-collapse:collapse;margin:24px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #ddd}th{width:40%;font-weight:600}
.total td{font-size:18px;font-weight:700}small{color:#666}@media print{button{display:none}}</style></head><body>
<h1>Kuitansi Pembayaran</h1><small>KawanCV · kawancv.web.id</small>
<table>${row("No. pesanan", p.order_id)}${row("Tanggal bayar", day(p.paid_at || p.created_at))}${row("Akun", email)}${row("Situs", site)}
${row("Paket", paymentLabel(p, plans))}<tr class="total"><th>Jumlah</th><td>${esc(rupiah(p.amount))}</td></tr>${row("Status", "Lunas")}</table>
<small>Dibayar melalui ${p.method === "manual" ? "transfer manual, dikonfirmasi admin" : "Midtrans"}. Dokumen ini bukti pembayaran, bukan faktur pajak.</small>
<p><button onclick="print()">Cetak / simpan PDF</button></p></body></html>`;
}
