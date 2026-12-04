import { createClient } from "@supabase/supabase-js";

export function connect(token?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key)
    throw new Error(
      "Add the Supabase settings from .env.example and restart the app.",
    );
  return createClient(
    url,
    key,
    token
      ? {
          global: { headers: { Authorization: "Bearer " + token } },
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        }
      : {},
  );
}
