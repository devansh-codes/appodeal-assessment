/**
 * Root layout: providers, splash handling and auth-based routing.
 *
 * Routing is declarative. Stack.Protected guards make the (app) group exist
 * only with a session, and the auth screens only without one. Signing in or
 * out (or a session expiring) re-renders the guards and the router moves the
 * user automatically.
 */
import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, type ErrorBoundaryProps, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { MessageView } from "@/components/ui/state-views";
import { AuthProvider, useAuth } from "@/features/auth/auth-provider";
import { envResult } from "@/lib/env";
import { createQueryClient } from "@/lib/query-client";
import { useTheme } from "@/theme/use-theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const { dark, colors } = useTheme();

  const navigationTheme = {
    ...(dark ? DarkTheme : DefaultTheme),
    colors: {
      ...(dark ? DarkTheme : DefaultTheme).colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
    },
  };

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={dark ? "light" : "dark"} />
      {envResult.ok ? (
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <SplashController />
            <RootNavigator />
          </AuthProvider>
        </QueryClientProvider>
      ) : (
        <ConfigError message={envResult.error} />
      )}
    </ThemeProvider>
  );
}

function SplashController() {
  const { isLoading } = useAuth();
  useEffect(() => {
    if (!isLoading) SplashScreen.hideAsync().catch(() => {});
  }, [isLoading]);
  return null;
}

function RootNavigator() {
  const { session, passwordRecovery } = useAuth();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!!session && !passwordRecovery}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* Opening a password-reset link signs the user in; they choose a new password before anything else. */}
      <Stack.Protected guard={!!session && passwordRecovery}>
        <Stack.Screen name="reset-password" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="sign-up" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
    </Stack>
  );
}

function ConfigError({ message }: { message: string }) {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <MessageView
      icon="construct-outline"
      title="App is not configured"
      message={`${message}\n\nCopy .env.example to .env and fill in your Supabase project values, then restart Expo.`}
    />
  );
}

/** Last-resort boundary: an unexpected render error shows a recoverable screen instead of a crash. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <MessageView
      icon="bug-outline"
      title="Something went wrong"
      message={__DEV__ ? error.message : "An unexpected error occurred."}
      action={{ label: "Try again", onPress: retry }}
    />
  );
}
