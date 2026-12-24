import React, { useEffect, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { currentSite, siteFeatures, domainRequest } from "../../lib/content";
import { normalizeDomain } from "../../lib/domains";
import { ROOT_DOMAIN } from "../../lib/edition";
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

  const typed = normalizeDomain(input, ROOT_DOMAIN);

  return (
    <>
      <Panel title="Alamat situs" desc="Tampil publik selama paket Starter, Lite, atau Pro aktif, juga setelah domain sendiri terhubung.">
        <div className="domain-row">
          <i className="bi bi-link-45deg"></i>
          <a href={free} target="_blank" rel="noopener noreferrer">{free.replace("https://", "")}</a>
          <CopyButton text={free} />
        </div>
      </Panel>

      <Panel title="Domain sendiri" desc="Pakai domain Anda, misalnya namaanda.com atau cv.namaanda.com. Domain dibeli terpisah di penyedia domain mana pun.">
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
              <strong><i className="bi bi-gem"></i> Domain sendiri khusus Pro</strong>
              <small>Tersedia di paket Pro, sudah termasuk gratis domain .my.id (misalnya {site.slug}.my.id).</small>
            </div>
            <Button className="btn-save" onClick={() => go("plan")}>Lihat paket</Button>
          </div>
        )}

        {info && !info.domain && pro && (
          <Form onSubmit={connect} className="domain-form">
            <Form.Control
              placeholder="namaanda.com"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Domain sendiri"
              isInvalid={!!input && !typed}
            />
            <Button type="submit" className="btn-save" disabled={busy || !typed}>
              {busy ? <Spinner size="sm" /> : <><i className="bi bi-plug"></i> Hubungkan</>}
            </Button>
            <Form.Control.Feedback type="invalid">Domain tidak valid, atau gunakan alamat gratis di atas untuk {ROOT_DOMAIN}.</Form.Control.Feedback>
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

            {!info.ready && info.records?.length > 0 && (
              <>
                <p className="mt-3 mb-2">
                  Masuk ke pengelola DNS di penyedia domain Anda, lalu tambahkan catatan berikut. Perubahan DNS bisa butuh beberapa menit sampai 48 jam.
                </p>
                <div className="table-responsive">
                  <table className="table table-sm dns-table">
                    <thead>
                      <tr><th>Tipe</th><th>Nama / Host</th><th>Nilai</th><th></th></tr>
                    </thead>
                    <tbody>
                      {info.records.map((r, i) => (
                        <tr key={i}>
                          <td><code>{r.type}</code></td>
                          <td><code>{r.name}</code></td>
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
              <Button variant="link" className="text-danger px-0" onClick={disconnect} disabled={busy}>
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
