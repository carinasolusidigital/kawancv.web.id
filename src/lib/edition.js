// Build-time edition switch. "selfhost" (default): one site per Supabase project, as sold today.
// "saas": many sites in one project (supabase/saas/schema.sql), chosen by hostname.
export const isSaas = import.meta.env.VITE_EDITION === "saas";
export const ROOT_DOMAIN = (import.meta.env.VITE_SAAS_ROOT_DOMAIN || "").toLowerCase();
