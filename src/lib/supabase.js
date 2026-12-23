import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.REACT_APP_SUPABASE_URL;
const key = import.meta.env.REACT_APP_SUPABASE_ANON_KEY;

// null when env vars are missing: the site then falls back to defaultContent.
export const supabase = url && key ? createClient(url, key) : null;
