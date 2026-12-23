import React, { useEffect, useState } from "react";
import { AVATAR as Foto, currentSite, getEvents, getVisits } from "../../lib/content";
import { isSaas } from "../../lib/edition";
import { FREE_STATS_DAYS, isPro } from "../../lib/plans";
import { supabase } from "../../lib/supabase";
import { getTemplate } from "../../data/templates";
import { navGroups, sections } from "./config";
import { Panel } from "./ui";

function Visits() {
  const [all, setAll] = useState(null);
  const [error, setError] = useState(false);
  const year = isSaas && isPro(currentSite()); // SaaS: Pro keeps a year, free only FREE_STATS_DAYS (enforced by RLS)
  useEffect(() => {
    if (supabase) getVisits(year ? 365 : 30).then(setAll, () => setError(true));
  }, [year]);
  if (error) return <p className="text-muted small mb-0">Statistik belum aktif. Jalankan ulang <code>setup.sql</code> versi 2 dari menu Database.</p>;
  if (!all) return <p className="text-muted small mb-0">Memuat…</p>;
  const days = all.slice(-30);
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((a, d) => a + d.count, 0);
  const week = days.slice(-7).reduce((a, d) => a + d.count, 0);
  return (
    <>
      <div className="visit-totals">
        {year && <span><strong>{all.reduce((a, d) => a + d.count, 0)}</strong> 1 tahun</span>}
        <span><strong>{total}</strong> 30 hari</span>
        <span><strong>{week}</strong> 7 hari</span>
        <span><strong>{days[days.length - 1].count}</strong> hari ini</span>
      </div>
      <div className="visit-chart" role="img" aria-label={`Kunjungan 30 hari terakhir: total ${total}`}>
        {days.map((d) => (
          <span key={d.day} title={`${d.day}: ${d.count}`} style={{ height: `${(d.count / max) * 100}%` }}></span>
        ))}
      </div>
      {isSaas && <Events pro={year} />}
      {isSaas && !year && <p className="text-muted small mt-2 mb-0">Paket Gratis menyimpan statistik {FREE_STATS_DAYS} hari terakhir. Pro: 1 tahun dan sumber kunjungan.</p>}
    </>
  );
}

// SaaS: CV and contact clicks over 30 days; visit sources for Pro (RLS hides them on the free plan).
function Events({ pro }) {
  const [ev, setEv] = useState(null);
  useEffect(() => {
    getEvents(30).then(setEv, () => setEv(null));
  }, []);
  if (!ev) return null;
  const top = Math.max(1, ...ev.sources.map(([, n]) => n));
  return (
    <>
      <div className="visit-totals mt-3">
        <span><strong>{ev.cv}</strong> klik Unduh CV (30 hari)</span>
        <span><strong>{ev.contact}</strong> klik email/WhatsApp (30 hari)</span>
      </div>
      {pro && (
        <div className="mt-2">
          <p className="small fw-semibold mb-1">Sumber kunjungan (30 hari)</p>
          {ev.sources.length === 0 && <p className="text-muted small mb-0">Belum ada data.</p>}
          {ev.sources.map(([src, n]) => (
            <div key={src} className="d-flex align-items-center gap-2 small">
              <span style={{ width: 140 }} className="text-truncate">{src}</span>
              <span className="bg-primary rounded" style={{ height: 8, width: `${(n / top) * 60}%`, minWidth: 4 }}></span>
              <span>{n}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function Overview({ content, go, unread = 0 }) {
  const cards = [
    { label: "Proyek", value: content.portfolio.length, icon: "bi-collection", color: "#ec4899", to: "portfolio" },
    { label: "Pengalaman", value: content.experience.length, icon: "bi-briefcase", color: "#f59e0b", to: "timeline" },
    { label: "Keahlian", value: content.skills.length, icon: "bi-lightning-charge", color: "#8b5cf6", to: "skills" },
    { label: "Pesan baru", value: unread, icon: "bi-inbox", color: "#ef4444", to: "messages" },
  ];
  return (
    <>
      <div className="welcome">
        <img src={content.profile.photo || Foto} alt="" />
        <div>
          <h2>Halo, {content.profile.name.split(" ")[0]} 👋</h2>
          <p>Kelola isi situs portofolio Anda dari sini. Perubahan langsung tampil setelah disimpan.</p>
          <button type="button" className="welcome-chip" onClick={() => go("template")}>
            <i className={`bi ${getTemplate(content.template).icon}`}></i> Template: {getTemplate(content.template).name}
          </button>
        </div>
      </div>
      <div className="stat-grid">
        {cards.map((c) => (
          <button type="button" key={c.label} className="stat-tile" style={{ "--c": c.color }} onClick={() => go(c.to)}>
            <span className="stat-icon"><i className={`bi ${c.icon}`}></i></span>
            <strong>{c.value}</strong>
            <span>{c.label}</span>
          </button>
        ))}
      </div>
      <Panel title="Kunjungan situs" desc="Dihitung sekali per sesi browser, tanpa cookie dan tanpa data pribadi.">
        <Visits />
      </Panel>
      <Panel title="Akses cepat">
        {navGroups.map((g) => {
          const items = sections.filter((s) => s.group === g.id && s.id !== "overview");
          if (!items.length) return null;
          return (
            <section key={g.id} className="quick-group" aria-labelledby={`quick-${g.id}`}>
              <h3 id={`quick-${g.id}`}>{g.label}</h3>
              <div className="quick-grid">
                {items.map((s) => (
                  <button type="button" key={s.id} className="quick-link" style={{ "--c": s.color }} onClick={() => go(s.id)}>
                    <span className="stat-icon"><i className={`bi ${s.icon}`}></i></span>
                    <span>
                      <strong>{s.label}</strong>
                      <small>{s.desc}</small>
                    </span>
                    <i className="bi bi-chevron-right"></i>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </Panel>
    </>
  );
}
