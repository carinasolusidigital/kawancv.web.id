import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { AVATAR, EMAIL_RE, featureOn, mergeContent, planCatalog, publishSite, saveContent } from "../../lib/content";
import templates, { templateGroups } from "../../data/templates";
import { TRIAL_FEATURES, allowed } from "../../lib/plans";
import ThemeMockup from "./ThemeMockup";
import { FieldGroup } from "./ui";

// SaaS: steps 2 and 3 after picking an address (step 1, CreateSite): template, then the basics, then publish.
// A fresh site starts with empty lists rather than the demo placeholders, so what goes live is only what was typed.
export default function Onboarding({ email, onDone }) {
  const [step, setStep] = useState(2);
  const [group, setGroup] = useState(templateGroups[0].value);
  const [tplId, setTplId] = useState("");
  const [profile, setProfile] = useState({ name: "", role: "", photo: "", about: "", email: email || "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // New sites are in the trial: offer only the trial package's templates, so publishing at the end can't fail.
  const [trialTpl, setTrialTpl] = useState(TRIAL_FEATURES.templates);
  useEffect(() => {
    planCatalog().then((list) => setTrialTpl(list.find((x) => x.id === "trial")?.features.templates ?? TRIAL_FEATURES.templates), () => {});
  }, []);
  const ids = templateGroups.find((g) => g.value === group).ids.filter((id) => allowed(trialTpl, id) && featureOn(templates.find((t) => t.id === id)?.flag));
  const more = Array.isArray(trialTpl) ? templates.length - trialTpl.length : 0;
  const ready = profile.name.trim() && profile.role.trim() && EMAIL_RE.test(profile.email.trim());

  const publish = async () => {
    setBusy(true);
    setErr("");
    const t = templates.find((x) => x.id === tplId);
    const base = mergeContent({});
    const content = mergeContent({
      template: t.id,
      theme: t.theme,
      profile: {
        ...base.profile,
        name: profile.name.trim(),
        role: profile.role.trim(),
        roles: [profile.role.trim()],
        photo: profile.photo,
        about: profile.about.trim(),
        heroLead: "",
        stats: [],
      },
      skills: [], tools: [], education: [], experience: [], portfolio: [],
      certificates: [], awards: [], languages: [], testimonials: [],
      contact: { address: "", email: profile.email.trim(), whatsapp: "", blog: "", socials: [] },
    });
    try {
      await saveContent(content);
      await publishSite();
      onDone();
    } catch (e) {
      setErr(e.message || "Gagal menyimpan. Coba lagi.");
      setBusy(false);
    }
  };

  return (
    <div className="dash-login">
      <div className="login-card onboard-card">
        <div className="setup-progress">
          {["Alamat", "Template", "Profil"].map((label, i) => (
            <div key={label} className={`setup-step ${step > i + 1 ? "done" : step === i + 1 ? "current" : ""}`}>
              <span>{step > i + 1 ? <i className="bi bi-check2"></i> : i + 1}</span>
              <small>{label}</small>
            </div>
          ))}
        </div>

        {step === 2 && (
          <>
            <h1>Apa profesi Anda?</h1>
            <p className="text-muted">Pilih tampilan yang paling cocok. Bisa diganti kapan saja{more > 0 ? `; ${more} template lain tersedia di paket berbayar` : ""}.</p>
            <div className="segmented mb-3 flex-wrap" role="group" aria-label="Bidang">
              {templateGroups.map((g) => (
                <button key={g.value} type="button" className={group === g.value ? "active" : ""} aria-pressed={group === g.value} onClick={() => setGroup(g.value)}>
                  {g.label}
                </button>
              ))}
            </div>
            <div className="onboard-templates">
              {templates.filter((t) => ids.includes(t.id)).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`onboard-tpl ${tplId === t.id ? "active" : ""}`}
                  aria-pressed={tplId === t.id}
                  onClick={() => setTplId(t.id)}
                >
                  <ThemeMockup theme={t.theme} profile={{ ...mergeContent({}).profile, name: profile.name || "Nama Anda" }} template={t} />
                  <strong><i className={`bi ${t.icon}`}></i> {t.name}</strong>
                </button>
              ))}
            </div>
            <div className="d-flex gap-2 mt-3">
              <Button variant="link" className="text-muted" onClick={onDone}>Lewati, atur sendiri</Button>
              <Button className="btn-save ms-auto px-4" disabled={!tplId} onClick={() => setStep(3)}>
                Lanjut <i className="bi bi-arrow-right"></i>
              </Button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1>Perkenalkan diri Anda</h1>
            <p className="text-muted">Cukup ini dulu. Pengalaman, pendidikan, dan portofolio bisa ditambahkan setelahnya.</p>
            <FieldGroup
              value={profile}
              onChange={setProfile}
              fields={[
                { key: "photo", label: "Foto (opsional)", type: "image", folder: "profile", fallback: AVATAR },
                { key: "name", label: "Nama lengkap", half: true },
                { key: "role", label: "Profesi / jabatan", half: true },
                { key: "email", label: "Email kontak (tampil di situs)" },
                { key: "about", label: "Bio singkat (opsional)", type: "textarea" },
              ]}
            />
            {err && <div className="login-error"><i className="bi bi-exclamation-circle"></i> {err}</div>}
            <div className="d-flex gap-2 mt-3">
              <Button variant="light" onClick={() => setStep(2)} disabled={busy}><i className="bi bi-arrow-left"></i> Kembali</Button>
              <Button className="btn-save ms-auto px-4" disabled={busy || !ready} onClick={publish}>
                {busy ? <Spinner size="sm" /> : <><i className="bi bi-rocket-takeoff"></i> Terbitkan situs saya</>}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
