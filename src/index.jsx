import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap-icons/font/bootstrap-icons.css";
import "./assets/css/custom.css";
import App from './App';
import { DASHBOARD, isSaas, ROOT_DOMAIN } from './lib/edition';
import { legacyUrl, siteBase, tenantKey } from './lib/tenant';

const Dashboard = lazy(() => import('./components/Dashboard'));
const CvPage = lazy(() => import('./components/CvPage'));
const Landing = lazy(() => import('./components/Landing'));
const Legal = lazy(() => import('./components/Legal'));
const { host, pathname, search, hash } = window.location;
const legacy = isSaas && legacyUrl(host, ROOT_DOMAIN);
if (legacy) window.location.replace(legacy + pathname.replace(/^\/$/, '') + search + hash); // andi.<root> → <root>/andi
// On <root>/andi the site's own routes ("/", "/cv") follow the slug.
// SaaS: the owners' dashboard moved from /admin to /users (/admin is the operator panel now). Old links that
// carry an owner action (invite, sign-up, referral, payment return) and /admin/operator keep working.
if (isSaas && pathname.startsWith('/admin')) {
  const q = new URLSearchParams(search);
  if (['undangan', 'daftar', 'ref', 'bayar'].some((k) => q.has(k))) window.location.replace('/users' + search + hash);
  else if (pathname.startsWith('/admin/operator')) window.history.replaceState(null, '', '/admin' + search + hash);
}
const path = pathname.slice(isSaas ? siteBase(host, ROOT_DOMAIN, pathname).length : 0).replace(/\/+$/, '') || '/';
const legal = isSaas && (path === '/syarat' || path === '/privasi');
// ?preview=1 (the dashboard's preview frame) shows the draft from localStorage, even on the app domain.
const noSite = isSaas && !new URLSearchParams(search).has('preview') && !tenantKey(host, ROOT_DOMAIN, search, pathname);
const Page = path.startsWith('/admin') || path.startsWith(DASHBOARD) ? Dashboard
  : path.startsWith('/cv') ? CvPage
  : legal ? () => <Legal page={path.slice(1)} />
  : noSite ? Landing // SaaS root/app domain: marketing page instead of a site
  : null;

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    {Page ? (
      <Suspense fallback={<div className="page-loader"><span></span></div>}>
        <Page />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);

