/**
 * Session state for the whole app.
 *
 * - Restores the persisted session on launch (isLoading until done, which keeps
 *   the splash screen up and avoids a flash of the sign-in screen).
 * - Subscribes to auth changes (sign in/out, token refresh, expiry), so the
 *   router's guards react immediately.
 * - Clears all cached server data on sign-out, so one user's tasks can never
 *   flash on screen for the next user.
 * - Completes email confirmation: when the app is opened from the confirmation
 *   link (cold or warm start), the session in the link signs the user in.
 */
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toAuthError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { EMAIL_CONFIRMED_URL, authRedirectUrl, parseAuthCallback } from "./auth-callback";
import type { SignInValues, SignUpValues } from "./validation";

export type SignUpResult =
  | { status: "signed_in" }
  | { status: "confirmation_required"; email: string }
  /** The email already belongs to a confirmed account. Supabase sends no email in this case. */
  | { status: "already_registered"; email: string };

interface AuthContextValue {
  session: Session | null;
  isLoading: boolean;
  /** Set when the app was opened from a confirmation link that could not sign the user in. */
  linkError: string | null;
  clearLinkError(): void;
  /** True after opening a password-reset link: the user must choose a new password first. */
  passwordRecovery: boolean;
  finishPasswordRecovery(): void;
  requestPasswordReset(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  signIn(values: SignInValues): Promise<void>;
  signUp(values: SignUpValues): Promise<SignUpResult>;
  /** Sends the sign-up confirmation email again (Supabase allows one per address per minute). */
  resendConfirmation(email: string): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  // Keeps the splash up on a cold start from a confirmation link until it is handled.
  const [isHandlingInitialLink, setIsHandlingInitialLink] = useState(true);
  const isLoading = isRestoring || isHandlingInitialLink;
  const [linkError, setLinkError] = useState<string | null>(null);
  const clearLinkError = useCallback(() => setLinkError(null), []);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const finishPasswordRecovery = useCallback(() => setPasswordRecovery(false), []);

  useEffect(() => {
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) setSession(data.session);
      })
      .catch(() => {
        // An unreadable stored session just means "signed out".
      })
      .finally(() => {
        if (mounted) setIsRestoring(false);
      });

    let currentUserId: string | undefined;
    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      // Drop cached server data on sign-out and whenever the account changes (e.g. a
      // confirmation link for another account), so one user's tasks never show for another.
      const nextUserId = nextSession?.user.id;
      if (event === "SIGNED_OUT" || (currentUserId && nextUserId && nextUserId !== currentUserId)) queryClient.clear();
      currentUserId = nextUserId;
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [queryClient]);

  // Email-confirmation links. onAuthStateChange above picks up the new session.
  useEffect(() => {
    const handle = async (url: string | null) => {
      const callback = parseAuthCallback(url);
      if (!callback) return;
      if (callback.kind === "error") {
        setLinkError(callback.message);
        return;
      }
      const { error } = await supabase.auth.setSession({
        access_token: callback.accessToken,
        refresh_token: callback.refreshToken,
      });
      if (error) {
        setLinkError(
          callback.type === "recovery"
            ? "That reset link has expired. Request a new one from “Forgot password?”."
            : "Your email is confirmed, but we couldn’t sign you in automatically. Please sign in.",
        );
        return;
      }
      setLinkError(null);
      setPasswordRecovery(callback.type === "recovery");
    };
    Linking.getInitialURL()
      .then(handle)
      .catch(() => {})
      .finally(() => setIsHandlingInitialLink(false));
    const subscription = Linking.addEventListener("url", ({ url }) => void handle(url));
    return () => subscription.remove();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isLoading,
      linkError,
      clearLinkError,
      passwordRecovery,
      finishPasswordRecovery,
      async requestPasswordReset(email) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl() });
        if (error) throw toAuthError(error);
      },
      async updatePassword(password) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw toAuthError(error);
      },
      async signIn({ email, password }) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw toAuthError(error);
      },
      async signUp({ email, password }) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          // The link confirms the email on a web page; the user then signs in here.
          options: { emailRedirectTo: EMAIL_CONFIRMED_URL },
        });
        if (error) throw toAuthError(error);
        // For an email that already has a confirmed account, Supabase returns an obfuscated user
        // with no identities and sends nothing (to resist account enumeration). Without this
        // check the app would wait for an email that never arrives.
        if (!data.session && data.user && (data.user.identities?.length ?? 0) === 0) {
          return { status: "already_registered", email };
        }
        // With email confirmation enabled, Supabase returns a user but no session.
        if (!data.session) return { status: "confirmation_required", email };
        return { status: "signed_in" };
      },
      async resendConfirmation(email) {
        const { error } = await supabase.auth.resend({
          type: "signup",
          email,
          options: { emailRedirectTo: EMAIL_CONFIRMED_URL },
        });
        if (error) throw toAuthError(error);
      },
      async signOut() {
        // Local scope: always succeeds offline, clearing this device's session.
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw toAuthError(error);
      },
    }),
    [session, isLoading, linkError, clearLinkError, passwordRecovery, finishPasswordRecovery],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
