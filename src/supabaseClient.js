import { createClient } from "@supabase/supabase-js";

// The URL is the same one your backend uses.
// The key here is the PUBLISHABLE key (safe to expose in a browser) —
// NOT the secret key from your backend's .env file. Get it from
// Supabase: Settings → API Keys → "Publishable key".
const SUPABASE_URL = "https://cblvlwvrtvhgjhgpnbvz.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_qSGs9_zZyrqF6T6vyOlI_Q_bPoz2pLU";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

export async function isGoogleSignInEnabled() {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
  });
  if (!response.ok) throw new Error("Could not check authentication settings");
  const settings = await response.json();
  return settings.external?.google === true;
}
