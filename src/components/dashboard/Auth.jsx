import React, { useEffect, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { supabase } from "../../lib/supabase";
import { EMAIL_RE, SLUG_RE, buildSetupSql, checkSetup, createSite, projectRef, rememberReferral } from "../../lib/content";
import { ROOT_DOMAIN } from "../../lib/edition";
import { CopyButton } from "./ui";

// allowSignup: SaaS edition, where anyone may create an account.
export function Login({ allowSignup = false }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [signup, setSignup] = useState(() => allowSignup && new URLSearchParams(window.location.search).has("daftar"));
  useEffect(() => {
    if (allowSignup) rememberReferral();
  }, []);
  const [sent, setSent] = useState(""); // "confirm" (sign-up) | "link" (magic link)
  const redirectTo = window.location.origin + "/admin";

  const magicLink = async () => {
    setErr("");
    if (!EMAIL_RE.test(email.trim())) return setErr("Isi email Anda dulu.");
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo } });
    setBusy(false);
    if (error) setErr(error.message);
    else setSent("link");
  };
  const google = async () => {
    setErr("");
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) setErr(/not enabled|provider/i.test(error.message) ? "Masuk dengan Google belum diaktifkan." : error.message);
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    if (signup && password.length < 8) return setErr("Password minimal 8 karakter.");
    setBusy(true);
    if (signup) {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
      if (error) setErr(error.message);
      else if (!data.session) setSent("confirm"); // email confirmation required
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setErr(error.message === "Invalid login credentials" ? "Email atau password salah." : error.message);
    }
    setBusy(false);
  };

  if (sent) {
    return (
      <div className="dash-login">
        <div className="login-card">
          <span className="dash-logo lg"><i className="bi bi-envelope-check"></i></span>
          <h1>Cek email Anda</h1>
          <p className="text-muted">
            Kami mengirim tautan {sent === "link" ? "masuk" : "konfirmasi"} ke <b>{email}</b>. Klik tautan itu, lalu Anda akan kembali ke sini.
          </p>
          <Button variant="light" className="w-100" onClick={() => { setSent(""); setSignup(false); }}>Kembali ke halaman masuk</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="dash-login">
      <Form onSubmit={submit} className="login-card">
        <span className="dash-logo lg"><i className="bi bi-stars"></i></span>
        <h1>{signup ? "Buat akun gratis" : "Selamat datang kembali"}</h1>
        <p className="text-muted">{signup ? "Punya situs CV sendiri dalam beberapa menit." : "Masuk untuk mengelola portofolio Anda."}</p>
        <Form.Group className="field" controlId="login-email">
          <Form.Label>Email</Form.Label>
          <div className="input-icon">
            <i className="bi bi-envelope"></i>
            <Form.Control type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </Form.Group>
        <Form.Group className="field" controlId="login-password">
          <Form.Label>Password</Form.Label>
          <div className="input-icon">
            <i className="bi bi-lock"></i>
            <Form.Control
              type={show ? "text" : "password"}
              autoComplete={signup ? "new-password" : "current-password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="button" className="input-toggle" onClick={() => setShow(!show)} aria-label={show ? "Sembunyikan password" : "Tampilkan password"}>
              <i className={`bi ${show ? "bi-eye-slash" : "bi-eye"}`}></i>
            </button>
          </div>
        </Form.Group>
        {err && <div className="login-error"><i className="bi bi-exclamation-circle"></i> {err}</div>}
        <Button type="submit" className="btn-save w-100 py-2" disabled={busy}>
          {busy ? <Spinner size="sm" /> : <>{signup ? "Daftar" : "Masuk"} <i className="bi bi-arrow-right"></i></>}
        </Button>
        {allowSignup && (
          <>
            {signup && (
              <p className="login-consent">
                Dengan mendaftar, Anda menyetujui <a href="/syarat" target="_blank">Syarat & Ketentuan</a> dan{" "}
                <a href="/privasi" target="_blank">Kebijakan Privasi</a>.
              </p>
            )}
            <div className="login-or"><span>atau</span></div>
            <Button variant="light" className="w-100 mb-2" onClick={google} disabled={busy}>
              <i className="bi bi-google"></i> {signup ? "Daftar" : "Masuk"} dengan Google
            </Button>
            {!signup && (
              <Button variant="light" className="w-100" onClick={magicLink} disabled={busy}>
                <i className="bi bi-magic"></i> Kirim tautan masuk ke email (tanpa password)
              </Button>
            )}
            <button type="button" className="login-switch" onClick={() => { setSignup(!signup); setErr(""); }}>
              {signup ? "Sudah punya akun? Masuk" : "Belum punya akun? Daftar gratis"}
            </button>
          </>
        )}
        <a href="/" className="login-back"><i className="bi bi-arrow-left"></i> Kembali ke situs</a>
      </Form>
    </div>
  );
}
export function EnvGuide() {
  return (
    <div className="dash-login">
      <div className="login-card setup-card">
        <span className="dash-logo lg"><i className="bi bi-plug"></i></span>
        <h1>Hubungkan ke Supabase</h1>
        <p className="text-muted">KawanCV menyimpan data di akun Supabase milik Anda. Ikuti langkah berikut sekali saja.</p>
        <ol className="setup-steps-list">
          <li>
            Buat proyek gratis di <a href="https://supabase.com/dashboard/new" target="_blank" rel="noopener noreferrer">supabase.com</a>.
          </li>
          <li>Buka <b>Project Settings → API</b> (atau <b>API Keys</b>), salin <b>Project URL</b> dan <b>anon public key</b>.</li>
          <li>
            Di Vercel: <b>Project → Settings → Environment Variables</b>, tambahkan:
            <div className="env-row"><code>REACT_APP_SUPABASE_URL</code><CopyButton text="REACT_APP_SUPABASE_URL" /></div>
            <div className="env-row"><code>REACT_APP_SUPABASE_ANON_KEY</code><CopyButton text="REACT_APP_SUPABASE_ANON_KEY" /></div>
          </li>
          <li>Buka tab <b>Deployments → Redeploy</b>, lalu kembali ke halaman ini.</li>
        </ol>
        <Button className="btn-save w-100" onClick={() => window.location.reload()}>
          <i className="bi bi-arrow-clockwise"></i> Saya sudah melakukannya, periksa lagi
        </Button>
      </div>
    </div>
  );
}
export function SetupWizard({ initial, onDone }) {
  const [step, setStep] = useState(1);
  const [status, setStatus] = useState(initial);
  const [email, setEmail] = useState("");
  const [sql, setSql] = useState("");
  const [checking, setChecking] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const ref = projectRef();
  const cleanEmail = email.trim().toLowerCase();
  const validEmail = EMAIL_RE.test(cleanEmail);

  useEffect(() => {
    if (!validEmail) return setSql("");
    buildSetupSql(cleanEmail).then(setSql, (e) => setNotice({ variant: "danger", text: e.message }));
  }, [cleanEmail, validEmail]);

  const check = async () => {
    setChecking(true);
    const r = await checkSetup();
    setStatus(r);
    setChecking(false);
    if (r.state === "ready") {
      setNotice(null);
      setStep(2);
    }
  };

  const createAdmin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: { emailRedirectTo: window.location.origin + "/admin" },
    });
    setBusy(false);
    if (error) {
      setNotice({
        variant: "danger",
        text: /registered|exists/i.test(error.message) ? "Akun dengan email ini sudah ada. Silakan masuk." : error.message,
      });
      return;
    }
    if (data.session) return onDone();
    setStep(3);
  };

  if (status.state === "credentials" || status.state === "error") {
    return (
      <div className="dash-login">
        <div className="login-card setup-card">
          <span className="dash-logo lg"><i className="bi bi-exclamation-triangle"></i></span>
          <h1>{status.state === "credentials" ? "Kredensial Supabase tidak valid" : "Tidak dapat terhubung"}</h1>
          <p className="text-muted">
            {status.state === "credentials"
              ? "Periksa kembali REACT_APP_SUPABASE_URL dan REACT_APP_SUPABASE_ANON_KEY di Vercel, lalu redeploy."
              : "Periksa koneksi internet atau status proyek Supabase Anda (proyek gratis bisa dijeda jika lama tidak dipakai)."}
          </p>
          <pre className="setup-error">{status.error}</pre>
          <Button className="btn-save w-100" onClick={check} disabled={checking}>
            {checking ? <Spinner size="sm" /> : <><i className="bi bi-arrow-clockwise"></i> Coba lagi</>}
          </Button>
        </div>
      </div>
    );
  }

  const stepsUi = ["Siapkan database", "Buat akun admin", "Selesai"];
  return (
    <div className="dash-login">
      <div className="login-card setup-card">
        <span className="dash-logo lg"><i className="bi bi-stars"></i></span>
        <h1>{status.upgrade ? "Perbarui database" : "Instalasi KawanCV"}</h1>
        <p className="text-muted">
          {status.upgrade
            ? "Versi baru butuh tabel tambahan (pesan, statistik, riwayat revisi). Jalankan ulang SQL di bawah; konten Anda tidak terhapus."
            : `Terhubung ke Supabase${ref ? ` (${ref})` : ""}. Tinggal dua langkah lagi.`}
        </p>
        <div className="setup-progress">
          {stepsUi.map((label, i) => (
            <div key={label} className={`setup-step ${step > i + 1 ? "done" : step === i + 1 ? "current" : ""}`}>
              <span>{step > i + 1 ? <i className="bi bi-check2"></i> : i + 1}</span>
              <small>{label}</small>
            </div>
          ))}
        </div>

        {step === 1 && (
          <>
            <Form.Group className="field">
              <Form.Label>Email admin</Form.Label>
              <div className="input-icon">
                <i className="bi bi-envelope"></i>
                <Form.Control type="email" placeholder="anda@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <Form.Text muted>Hanya email ini yang boleh mengubah konten. Dipakai juga untuk login.</Form.Text>
            </Form.Group>
            {sql && (
              <>
                <ol className="setup-steps-list">
                  <li>Salin SQL di bawah.</li>
                  <li>
                    Buka <b>SQL Editor</b> di Supabase, tempel, lalu klik <b>Run</b>.
                  </li>
                  <li>Kembali ke sini dan klik <b>Periksa instalasi</b>.</li>
                </ol>
                <div className="sql-box">
                  <div className="sql-box-bar">
                    <span><i className="bi bi-filetype-sql"></i> setup.sql</span>
                    <div className="d-flex gap-2">
                      <CopyButton text={sql} label="Salin SQL" />
                      {ref && (
                        <a className="btn btn-sm btn-light" href={`https://supabase.com/dashboard/project/${ref}/sql/new`} target="_blank" rel="noopener noreferrer">
                          <i className="bi bi-box-arrow-up-right"></i> Buka SQL Editor
                        </a>
                      )}
                    </div>
                  </div>
                  <pre>{sql}</pre>
                </div>
                {status.state === "setup" && status !== initial && (
                  <div className="login-error"><i className="bi bi-exclamation-circle"></i> Database belum siap: {status.error}</div>
                )}
                <Button className="btn-save w-100 py-2" onClick={check} disabled={checking}>
                  {checking ? <Spinner size="sm" /> : <><i className="bi bi-search"></i> Periksa instalasi</>}
                </Button>
              </>
            )}
          </>
        )}

        {step === 2 && (
          <Form onSubmit={createAdmin}>
            <div className="setup-ok"><i className="bi bi-check-circle-fill"></i> Database siap dipakai.</div>
            <Form.Group className="field">
              <Form.Label>Email admin</Form.Label>
              <Form.Control type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <Form.Text muted>Harus sama dengan email di SQL tadi.</Form.Text>
            </Form.Group>
            <Form.Group className="field">
              <Form.Label>Password</Form.Label>
              <Form.Control type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
              <Form.Text muted>Minimal 8 karakter.</Form.Text>
            </Form.Group>
            {notice && <div className="login-error"><i className="bi bi-exclamation-circle"></i> {notice.text}</div>}
            <Button type="submit" className="btn-save w-100 py-2" disabled={busy || !validEmail}>
              {busy ? <Spinner size="sm" /> : <>Buat akun admin <i className="bi bi-arrow-right"></i></>}
            </Button>
            <button type="button" className="login-back w-100 border-0 bg-transparent" onClick={onDone}>
              Saya sudah punya akun admin → Masuk
            </button>
          </Form>
        )}

        {step === 3 && (
          <>
            <div className="setup-ok"><i className="bi bi-envelope-check-fill"></i> Akun dibuat. Cek email <b>{cleanEmail}</b> untuk konfirmasi.</div>
            <p className="text-muted small">
              Tidak menerima email? Buka Supabase → <b>Authentication → Users</b>, klik akun Anda, lalu pilih <b>Confirm user</b>.
              {ref && (
                <> <a href={`https://supabase.com/dashboard/project/${ref}/auth/users`} target="_blank" rel="noopener noreferrer">Buka halaman Users</a>.</>
              )}
            </p>
            <p className="text-muted small">
              Disarankan: matikan <b>Allow new users to sign up</b> di Authentication → Sign In / Providers. Tanpa itu pun, hanya email admin yang bisa mengubah konten.
            </p>
            <Button className="btn-save w-100 py-2" onClick={onDone}>
              Ke halaman masuk <i className="bi bi-arrow-right"></i>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

// SaaS: first visit after signing up. Pick the site's address (its slug).
export function CreateSite({ onCreated, onCancel }) {
  const [slug, setSlug] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = slug.trim().toLowerCase();

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      onCreated(await createSite(clean));
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };

  return (
    <div className="dash-login">
      <Form onSubmit={submit} className="login-card">
        <span className="dash-logo lg"><i className="bi bi-globe2"></i></span>
        <h1>Pilih alamat situs Anda</h1>
        <p className="text-muted">Alamat ini dipakai untuk membagikan CV Anda. Domain sendiri bisa ditambahkan nanti.</p>
        <Form.Group className="field">
          <Form.Label>Alamat</Form.Label>
          <div className="slug-input">
            <Form.Control
              autoFocus
              required
              placeholder="nama-anda"
              value={slug}
              maxLength={30}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              aria-describedby="slug-suffix"
            />
            <span id="slug-suffix">.{ROOT_DOMAIN || "domain-anda"}</span>
          </div>
          <Form.Text muted>3–30 karakter: huruf kecil, angka, dan tanda hubung.</Form.Text>
        </Form.Group>
        {err && <div className="login-error"><i className="bi bi-exclamation-circle"></i> {err}</div>}
        <Button type="submit" className="btn-save w-100 py-2" disabled={busy || !SLUG_RE.test(clean)}>
          {busy ? <Spinner size="sm" /> : <>Buat situs <i className="bi bi-arrow-right"></i></>}
        </Button>
        {onCancel ? (
          <button type="button" className="login-switch" onClick={onCancel}>Batal</button>
        ) : (
          <button type="button" className="login-switch" onClick={() => supabase.auth.signOut()}>Keluar</button>
        )}
      </Form>
    </div>
  );
}
