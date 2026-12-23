import React, { useEffect, useMemo, useState } from "react";
import Home from "./components/Home";
import Header from "./components/Header";
import { applyLook, isPreview, loadPublicContent, localize, NOT_FOUND, PREVIEW_KEY, readPreview, trackVisit } from "./lib/content";
import strings, { getLang } from "./data/i18n";
import { ROOT_DOMAIN } from "./lib/edition";
import { dashboardUrl } from "./lib/tenant";

function App() {
  const [raw, setRaw] = useState(null);
  const [down, setDown] = useState(false);
  const [missing, setMissing] = useState(false);
  const [lang, setLang] = useState(getLang);

  useEffect(() => {
    loadPublicContent().then((c) => {
      if (c === NOT_FOUND) return setMissing(true);
      if (!c) return setDown(true);
      setRaw(c);
      trackVisit(); // after loading: the SaaS edition needs the site id
    });
    if (!isPreview()) return;
    // Live preview: re-render whenever the dashboard (another tab or parent page) writes a new draft.
    document.body.dataset.preview = "";
    const onStorage = (e) => {
      if (e.key !== PREVIEW_KEY) return;
      const draft = readPreview();
      if (draft) setRaw(draft);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const effLang = raw?.settings?.bilingual ? lang : "id";
  const content = useMemo(() => raw && localize(raw, effLang), [raw, effLang]);
  const template = useMemo(() => raw && applyLook(raw, effLang), [raw, effLang]);
  const ui = strings[effLang];

  useEffect(() => {
    if (!content) return;
    document.title = [content.profile.name, content.profile.role].filter(Boolean).join(" — ");
    document.documentElement.lang = effLang;
  }, [content, effLang]);

  const changeLang = (l) => {
    const url = new URL(window.location.href);
    if (l === "en") url.searchParams.set("lang", "en");
    else url.searchParams.delete("lang");
    window.history.replaceState(null, "", url);
    setLang(l);
  };

  if (missing) {
    return (
      <div className="maintenance">
        <div>
          <i className="bi bi-signpost-split"></i>
          <h1>{strings[lang].notFoundTitle}</h1>
          <p>{strings[lang].notFoundText}</p>
          <a href={dashboardUrl(window.location.host, ROOT_DOMAIN)} className="btn-primary-modern">
            <i className="bi bi-stars"></i> {strings[lang].notFoundCta}
          </a>
        </div>
      </div>
    );
  }

  if (down) {
    return (
      <div className="maintenance">
        <div>
          <i className="bi bi-tools"></i>
          <h1>{strings[lang].maintenanceTitle}</h1>
          <p>{strings[lang].maintenanceText}</p>
          <button type="button" className="btn-primary-modern" onClick={() => window.location.reload()}>
            <i className="bi bi-arrow-clockwise"></i> {strings[lang].reload}
          </button>
        </div>
      </div>
    );
  }

  if (!content) {
    return (
      <div className="page-loader">
        <span></span>
      </div>
    );
  }

  return (
    <>
      {isPreview() && window.self === window.top && (
        <div className="preview-badge"><i className="bi bi-eye"></i> {ui.previewBadge}</div>
      )}
      <Header content={content} template={template} ui={ui} lang={effLang} onLang={changeLang} />
      <Home content={content} template={template} ui={ui} lang={effLang} />
    </>
  );
}

export default App;
