/**
 * Email-confirmation deep links.
 *
 * Sign-up asks Supabase to redirect the confirmation link back into the app
 * (aitaskmanager://auth/callback in a build, exp://…/--/auth/callback in Expo Go).
 * Supabase verifies the email server-side, then redirects with the new session
 * in the URL fragment: #access_token=…&refresh_token=…, or #error=…&error_code=….
 */
import * as Linking from "expo-linking";

export const AUTH_CALLBACK_PATH = "auth/callback";

/**
 * Where the sign-up confirmation link lands: a static "Email confirmed" page
 * (web/auth/confirmed, deployed with EAS Hosting). Opening the app straight from
 * a mail app's browser is unreliable (Expo Go, in-app browsers, other devices),
 * so the link only confirms the email and the user then signs in in the app.
 */
export const EMAIL_CONFIRMED_URL =
  process.env.EXPO_PUBLIC_EMAIL_CONFIRMED_URL ?? "https://ai-task-manager.expo.app/auth/confirmed/";

/**
 * Where Supabase should send the user after they tap an email link, or
 * undefined to fall back to the project's Site URL (aitaskmanager://auth/callback).
 *
 * Expo Go builds the URL from however it reached the dev server:
 * - simulator: exp://127.0.0.1:8081. "localhost" reaches the same server, and
 *   Supabase accepts hostnames, so swap it.
 * - phone on the LAN: exp://192.168.x.x:8081. Supabase's firewall rejects any
 *   request carrying a raw-IP redirect with an HTML "Attention Required" page,
 *   which breaks sign-up entirely, so send no redirect at all. The email is still
 *   confirmed; the user signs in by hand. `npx expo start --tunnel` (a hostname)
 *   or a development build keeps the link opening the app.
 */
export function authRedirectUrl(): string | undefined {
  return toRedirectableUrl(Linking.createURL(AUTH_CALLBACK_PATH));
}

export function toRedirectableUrl(url: string): string | undefined {
  const swapped = url.replace(/^(exps?:\/\/)127\.0\.0\.1(?=[:/]|$)/, "$1localhost");
  return hasIpHost(swapped) ? undefined : swapped;
}

function hasIpHost(url: string): boolean {
  const host = /^[a-z][a-z0-9+.-]*:\/\/(\[[^\]]*\]|[^/:?#]*)/i.exec(url)?.[1] ?? "";
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
}

export type AuthCallback =
  | { kind: "session"; accessToken: string; refreshToken: string; type: string | null }
  | { kind: "error"; message: string };

/** Returns null for any URL that is not an auth callback, so other deep links are left alone. */
export function parseAuthCallback(url: string | null | undefined): AuthCallback | null {
  if (!url) return null;
  const hashIndex = url.indexOf("#");
  const queryIndex = url.indexOf("?");
  const pathEnd = Math.min(...[hashIndex, queryIndex, url.length].filter((i) => i >= 0));
  if (!url.slice(0, pathEnd).replace(/\/+$/, "").endsWith(AUTH_CALLBACK_PATH)) return null;

  // Supabase puts results in the fragment; errors can also arrive as query params.
  const params = new URLSearchParams();
  const add = (part: string) => new URLSearchParams(part).forEach((value, key) => params.set(key, value));
  if (queryIndex >= 0) add(url.slice(queryIndex + 1, hashIndex > queryIndex ? hashIndex : undefined));
  if (hashIndex >= 0) add(url.slice(hashIndex + 1));

  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  // type is "signup", "recovery" (password reset), "magiclink" or "email_change".
  if (accessToken && refreshToken) return { kind: "session", accessToken, refreshToken, type: params.get("type") };

  const code = params.get("error_code") ?? params.get("error");
  if (code) return { kind: "error", message: callbackErrorMessage(code) };
  return { kind: "error", message: "That link didn’t work. Sign in with your email and password." };
}

function callbackErrorMessage(code: string): string {
  if (code === "otp_expired") {
    return "This confirmation link has expired or was already used. If you already confirmed, just sign in.";
  }
  return "We couldn’t confirm your email from that link. Try signing in, or sign up again for a new link.";
}
