import React, { useEffect, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { currentSite, siteFeatures, domainRequest } from "../../lib/content";
import { myId, normalizeDomain } from "../../lib/domains";
import { ROOT_DOMAIN } from "../../lib/edition";
import { isLive } from "../../lib/plans";
import { siteUrl } from "../../lib/tenant";
import { CopyButton, Panel } from "./ui";
import { ask } from "./dialog";

// SaaS: the free <slug>.<root> address, and connecting the user's own domain (api/domain.js does the work).
export default function DomainSettings({ notify, onChange, go }) {
  const site = currentSite();
  const pro = siteFeatures().domain; // v16: domain is a package feature
  const free = siteUrl(site.slug, ROOT_DOMAIN);
  const [info, setInfo] = useState(site.custom_domain ? null : { domain: null }); // null = checking
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = async (method, body) => {
    setBusy(true);
    setErr("");
    try {
      const r = await domainRequest(method, body);
      setInfo(r);
      onChange(currentSite());
      return r;
    } catch (e) {
      setErr(e.message);
      if (!info) setInfo({ domain: site.custom_domain, ready: false, records: [] });
      return null;
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (site.custom_domain) run("GET");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // While DNS is pending, check again every minute (10 times at most, only while this tab is visible).
  const waiting = !!info?.domain && !info.ready && !info.error;
  const [checks, setChecks] = useState(0);
  useEffect(() => {
    if (!waiting || checks >= 10) return;
    const t = setTimeout(() => {
      if (document.visibilityState === "visible") run("GET");
      setChecks((n) => n + 1);
    }, 60000);
    return () => clearTimeout(t);
  }, [waiting, checks]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async (e) => {
    e.preventDefault();
    const r = await run("POST", { domain: input });
    if (r) {
      setInput("");
      notify("success", "Domain ditambahkan. Atur DNS sesuai petunjuk di bawah.");
    }
  };
  const disconnect = async () => {
    if (!(await ask(`Lepas domain ${info.domain}? Situs tetap bisa dibuka di ${free.replace("https://", "")}.`))) return;
    if (await run("DELETE")) notify("success", "Domain dilepas.");
  };

  const clean = normalizeDomain(input, ROOT_DOMAIN);
  const typed = myId(clean);
  const live = isLive(site);

  return (
    <>
      <Panel title="Alamat situs" desc="Alamat gratis ini selalu milik Anda dan tetap berfungsi walau domain .my.id terhubung.">
        <div className="domain-row">
          <i className="bi bi-link-45deg"></i>
          <a href={free} target="_blank" rel="noopener noreferrer">{free.replace("https://", "")}</a>
          <CopyButton text={free} />
          <span className={`domain-badge ${live ? "ok" : "wait"}`}>
            <i className={`bi ${live ? "bi-globe2" : "bi-eye-slash"}`}></i> {live ? "Tampil publik" : "Belum tampil publik"}
          </span>
        </div>
        {!live && (
          <p className="small text-muted mt-2 mb-0">
            Trial atau paket Anda tidak aktif, jadi pengunjung belum bisa membuka situs.{" "}
            <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => go("plan")}>Pilih paket</button>
          </p>
        )}
      </Panel>

      <Panel title="Domain .my.id" desc="Pakai domain .my.id, misalnya namaanda.my.id atau cv.namaanda.my.id. Domain lain tidak bisa dihubungkan.">
        {!info && (
          <p className="text-muted mb-0"><Spinner size="sm" /> Memeriksa domain…</p>
        )}

        {info && !info.domain && pro && site.plan === "pro" && (
          <div className="trial-box">
            <div>
              <strong><i className="bi bi-gift"></i> Gratis domain .my.id</strong>
              <small>Paket Pro sudah termasuk satu domain, misalnya {site.slug}.my.id. Kirim nama domain pilihan Anda; kami daftarkan dan hubungkan ke situs ini.</small>
            </div>
            <Button className="btn-save" href={`mailto:halo@${ROOT_DOMAIN}?subject=${encodeURIComponent(`Domain .my.id untuk ${site.slug}`)}`}>Minta domain</Button>
          </div>
        )}
        {info && !info.domain && !pro && (
          <div className="trial-box">
            <div>
              <strong><i className="bi bi-gem"></i> Domain .my.id khusus Pro</strong>
              <small>Tersedia di paket Pro, sudah termasuk gratis domain .my.id (misalnya {site.slug}.my.id).</small>
            </div>
            <Button className="btn-save" onClick={() => go("plan")}>Lihat paket</Button>
          </div>
        )}

        {info && !info.domain && pro && (
          <Form onSubmit={connect} className="domain-form">
            <Form.Control
              placeholder="namaanda.my.id"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Domain .my.id"
              isInvalid={!!input && !typed}
            />
            <Button type="submit" className="btn-save" disabled={busy || !typed}>
              {busy ? <Spinner size="sm" /> : <><i className="bi bi-plug"></i> Hubungkan</>}
            </Button>
            <Form.Control.Feedback type="invalid">
              {clean ? `${clean} bukan domain .my.id. Hanya domain .my.id yang bisa dihubungkan.` : "Masukkan domain berakhiran .my.id, misalnya namaanda.my.id."}
            </Form.Control.Feedback>
            {typed && clean !== input.trim().toLowerCase() && <Form.Text muted className="w-100">Akan dihubungkan sebagai <b>{clean}</b>.</Form.Text>}
          </Form>
        )}

        {info?.domain && (
          <>
            {!pro && (
              <div className="login-error mb-3">
                <i className="bi bi-exclamation-circle"></i> Paket Pro Anda berakhir, jadi domain ini tidak menampilkan situs.{" "}
                <button type="button" className="btn btn-link p-0 align-baseline" onClick={() => go("plan")}>Perpanjang Pro</button>
              </div>
            )}
            <div className="domain-row">
              <span className={`domain-badge ${info.ready ? "ok" : "wait"}`}>
                <i className={`bi ${info.ready ? "bi-check-circle-fill" : "bi-hourglass-split"}`}></i>
                {info.ready ? "Aktif" : !info.configured ? "Menunggu DNS" : "Menunggu verifikasi"}
              </span>
              <a href={`https://${info.domain}`} target="_blank" rel="noopener noreferrer">{info.domain}</a>
            </div>

            {info.error && <div className="login-error mt-3 mb-0"><i className="bi bi-exclamation-circle"></i> {info.error}</div>}
            {!info.ready && info.records?.length > 0 && (
              <>
                <ol className="domain-steps mt-3">
                  <li>Masuk ke pengelola DNS di tempat Anda membeli domain.</li>
                  <li>Tambahkan setiap catatan di bawah. Isi kolom Nama persis seperti tertulis (<code>@</code> berarti domain utama).</li>
                  <li>Tunggu beberapa menit sampai 48 jam. Halaman ini memeriksa otomatis setiap menit, atau klik Periksa lagi.</li>
                </ol>
                <div className="table-responsive">
                  <table className="table table-sm dns-table">
                    <thead>
                      <tr><th>Tipe</th><th>Nama / Host</th><th>Nilai</th><th></th></tr>
                    </thead>
                    <tbody>
                      {info.records.map((r, i) => (
                        <tr key={i}>
                          <td><code>{r.type}</code></td>
                          <td><code>{r.name}</code>{r.name !== "@" && <CopyButton text={r.name} />}</td>
                          <td><code className="dns-value">{r.value}</code></td>
                          <td><CopyButton text={r.value} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-muted small">Hapus catatan A atau CNAME lama untuk nama yang sama agar tidak bentrok.</p>
              </>
            )}
            {info.ready && (
              <p className="text-muted small mt-2 mb-0">
                Situs Anda kini terbuka di {info.domain}. Sertifikat HTTPS dipasang otomatis.
              </p>
            )}

            <div className="d-flex gap-2 flex-wrap mt-3">
              {!info.ready && (
                <Button variant="light" onClick={() => run("GET")} disabled={busy}>
                  {busy ? <Spinner size="sm" /> : <><i className="bi bi-arrow-clockwise"></i> Periksa lagi</>}
                </Button>
              )}
              {waiting && checks < 10 && <span className="text-muted small align-self-center">Diperiksa otomatis setiap menit…</span>}
              <Button variant="link" className="text-danger px-0 ms-auto" onClick={disconnect} disabled={busy}>
                <i className="bi bi-x-circle"></i> Lepas domain
              </Button>
            </div>
          </>
        )}

        {err && <div className="login-error mt-3 mb-0"><i className="bi bi-exclamation-circle"></i> {err}</div>}
      </Panel>
    </>
  );
}
