import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap-icons/font/bootstrap-icons.css";
import "./assets/css/custom.css";
import App from './App';
import { isSaas, ROOT_DOMAIN } from './lib/edition';
import { tenantKey } from './lib/tenant';

const Dashboard = lazy(() => import('./components/Dashboard'));
const CvPage = lazy(() => import('./components/CvPage'));
const Landing = lazy(() => import('./components/Landing'));
const Legal = lazy(() => import('./components/Legal'));
const path = window.location.pathname.replace(/\/+$/, '') || '/';
const legal = isSaas && (path === '/syarat' || path === '/privasi');
const noSite = isSaas && !tenantKey(window.location.host, ROOT_DOMAIN, window.location.search);
const Page = path.startsWith('/admin') ? Dashboard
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

