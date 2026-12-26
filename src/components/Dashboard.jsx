import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { acceptInvite, checkSetup, getMySite, reportError } from "../lib/content";
import { DASHBOARD, isSaas } from "../lib/edition";
import { CreateSite, EnvGuide, Login, SetupWizard } from "./dashboard/Auth";
import Editor from "./dashboard/Editor";
import Onboarding from "./dashboard/Onboarding";
import Operator from "./dashboard/Operator";
import { ask } from "./dashboard/dialog";

export default function Dashboard() {
  const [session, setSession] = useState(undefined);
  const [setup, setSetup] = useState(null);
  const [wizard, setWizard] = useState(false);
  const [site, setSite] = useState(undefined); // SaaS: undefined = loading, null = none yet
  const [siteErr, setSiteErr] = useState("");
  const [onboarding, setOnboarding] = useState(false);
  const [adding, setAdding] = useState(false); // Agency: creating another site

  useEffect(() => {
    if (!supabase) return;
    checkSetup().then((r) => {
      setSetup(r);
      setWizard(r.state !== "ready");
    });
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;
  useEffect(() => {
    if (!isSaas || !userId) return;
    setSite(undefined);
    // ?undangan=<token>: a client opening an agency's invite link (after signing in or up).
    const invite = new URLSearchParams(window.location.search).get("undangan");
    const load = invite
      ? acceptInvite(invite).catch((e) => getMySite().then((s) => ask(e.message, { alert: true }).then(() => s)))
      : getMySite();
    if (invite) window.history.replaceState(null, "", DASHBOARD);
    load.then(setSite, (e) => setSiteErr(e.message));
  }, [userId]);

  // v41: browser errors of signed-in users go to the operator (tab Masukan), so beta bugs surface without a report.
  useEffect(() => {
    if (!isSaas || !userId) return;
    const page = () => window.location.pathname + window.location.hash;
    const onError = (e) => reportError(e.error || e.message, page());
    const onRejection = (e) => reportError(e.reason, page());
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [userId]);

  if (!supabase) return <EnvGuide />;
  if (!setup || session === undefined) return <div className="page-loader"><span></span></div>;
  if (isSaas && wizard) return <ServiceDown message={setup.error} />;
  if (wizard) return <SetupWizard initial={setup} onDone={() => setWizard(false)} />;
  const operator = isSaas && window.location.pathname.startsWith("/admin"); // SaaS /admin = operator panel
  if (!session) return <Login allowSignup={isSaas && !operator} />;
  if (operator) return <Operator />;
  if (isSaas) {
    if (siteErr) return <ServiceDown message={siteErr} />;
    if (site === undefined) return <div className="page-loader"><span></span></div>;
    if (!site || adding) return <CreateSite onCreated={(s) => { setSite(s); setAdding(false); setOnboarding(true); }} onCancel={site ? () => setAdding(false) : null} />;
    if (onboarding) return <Onboarding email={session.user.email} onDone={() => setOnboarding(false)} />;
  }
  return <Editor key={site?.id} session={session} onAddSite={() => setAdding(true)} />;
}

// SaaS: the operator's database isn't reachable or not set up. Users can't fix this, so no wizard.
function ServiceDown({ message }) {
  return (
    <div className="dash-login">
      <div className="login-card">
        <span className="dash-logo lg"><i className="bi bi-cloud-slash"></i></span>
        <h1>Layanan sedang tidak tersedia</h1>
        <p className="text-muted">Silakan coba lagi beberapa saat lagi.</p>
        <pre className="setup-error">{message}</pre>
        <button type="button" className="btn btn-light w-100" onClick={() => window.location.reload()}>
          <i className="bi bi-arrow-clockwise"></i> Coba lagi
        </button>
      </div>
    </div>
  );
}
