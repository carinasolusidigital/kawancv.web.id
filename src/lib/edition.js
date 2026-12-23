// Build-time edition switch. "selfhost" (default): one site per Supabase project, as sold today.
// "saas": many sites in one project (supabase/saas/schema.sql), chosen by hostname.
export const isSaas = import.meta.env.VITE_EDITION === "saas";
export const ROOT_DOMAIN = (import.meta.env.VITE_SAAS_ROOT_DOMAIN || "").toLowerCase();
// Site owners' dashboard: /users in the SaaS (/admin is the operator panel there), /admin when self-hosted.
export const DASHBOARD = isSaas ? "/users" : "/admin";
