import { createClient, processLock } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { envResult } from "./env";
import { sessionStorage } from "./secure-storage";

// With invalid config the app shows a configuration screen (see _layout.tsx)
// instead of crashing; the placeholder client is never used in that case.
const url = envResult.ok ? envResult.env.supabaseUrl : "http://invalid.localhost";
const key = envResult.ok ? envResult.env.supabaseKey : "invalid-key-placeholder-000000";

export const supabase = createClient(url, key, {
  auth: {
    storage: sessionStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // Serialises token refreshes across concurrent requests.
    lock: processLock,
  },
});

// Refresh tokens only while the app is in the foreground. This saves battery
// and avoids refreshes being killed mid-flight in the background.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
