import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { AuthProvider, useAuth } from "./auth-provider";

jest.mock("expo-linking", () => ({
  createURL: (path: string) => `aitaskmanager://${path}`,
  getInitialURL: jest.fn().mockResolvedValue(null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      signUp: jest.fn(),
      resend: jest.fn(),
      setSession: jest.fn(),
      resetPasswordForEmail: jest.fn(),
      updateUser: jest.fn(),
    },
  },
}));

const auth = supabase.auth as unknown as {
  signUp: jest.Mock;
  resend: jest.Mock;
  setSession: jest.Mock;
  resetPasswordForEmail: jest.Mock;
  updateUser: jest.Mock;
  onAuthStateChange: jest.Mock;
};
const values = { email: "dev@example.com", password: "password123", confirmPassword: "password123" };

function wrapper({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

async function setup() {
  const hook = await renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
}

beforeEach(() => jest.clearAllMocks());

describe("AuthProvider.signUp", () => {
  it("asks for the confirmation link to come back into the app", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null, user: { identities: [{}] } }, error: null });
    const { result } = await setup();
    await act(async () => {
      await result.current.signUp(values);
    });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: values.email,
      password: values.password,
      options: { emailRedirectTo: "https://ai-task-manager.expo.app/auth/confirmed/" },
    });
  });

  it("reports a new account that must confirm its email", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null, user: { identities: [{}] } }, error: null });
    const { result } = await setup();
    await expect(result.current.signUp(values)).resolves.toEqual({
      status: "confirmation_required",
      email: values.email,
    });
  });

  it("detects an email that already has a confirmed account (Supabase sends nothing)", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null, user: { identities: [] } }, error: null });
    const { result } = await setup();
    await expect(result.current.signUp(values)).resolves.toEqual({ status: "already_registered", email: values.email });
  });

  it("signs straight in when confirmation is turned off", async () => {
    auth.signUp.mockResolvedValue({
      data: { session: { access_token: "t" }, user: { identities: [{}] } },
      error: null,
    });
    const { result } = await setup();
    await expect(result.current.signUp(values)).resolves.toEqual({ status: "signed_in" });
  });
});

describe("AuthProvider.resendConfirmation", () => {
  it("resends the sign-up email with the in-app redirect", async () => {
    auth.resend.mockResolvedValue({ error: null });
    const { result } = await setup();
    await act(async () => {
      await result.current.resendConfirmation("dev@example.com");
    });
    expect(auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "dev@example.com",
      options: { emailRedirectTo: "https://ai-task-manager.expo.app/auth/confirmed/" },
    });
  });
});

describe("AuthProvider deep links", () => {
  it("signs in from a confirmation link without entering password recovery", async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValueOnce(
      "aitaskmanager://auth/callback#access_token=a&refresh_token=r&type=signup",
    );
    auth.setSession.mockResolvedValue({ error: null });
    const { result } = await setup();
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: "a", refresh_token: "r" });
    expect(result.current.passwordRecovery).toBe(false);
    expect(result.current.linkError).toBeNull();
  });

  it("enters password recovery from a reset link", async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValueOnce(
      "aitaskmanager://auth/callback#access_token=a&refresh_token=r&type=recovery",
    );
    auth.setSession.mockResolvedValue({ error: null });
    const { result } = await setup();
    await waitFor(() => expect(result.current.passwordRecovery).toBe(true));
    await act(async () => result.current.finishPasswordRecovery());
    expect(result.current.passwordRecovery).toBe(false);
  });

  it("explains an expired link", async () => {
    (Linking.getInitialURL as jest.Mock).mockResolvedValueOnce(
      "aitaskmanager://auth/callback#error=access_denied&error_code=otp_expired",
    );
    const { result } = await setup();
    expect(result.current.linkError).toMatch(/expired/);
    expect(auth.setSession).not.toHaveBeenCalled();
  });
});

describe("AuthProvider password reset", () => {
  it("sends the reset email with the in-app redirect, and updates the password", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    auth.updateUser.mockResolvedValue({ error: null });
    const { result } = await setup();
    await act(async () => {
      await result.current.requestPasswordReset("dev@example.com");
      await result.current.updatePassword("brand-new-pass");
    });
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("dev@example.com", {
      redirectTo: "aitaskmanager://auth/callback",
    });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "brand-new-pass" });
  });
});

describe("AuthProvider cache isolation", () => {
  it("clears cached data when the signed-in user changes", async () => {
    const client = new QueryClient();
    const clear = jest.spyOn(client, "clear");
    const Wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    );
    await renderHook(() => useAuth(), { wrapper: Wrapper });
    const listener = auth.onAuthStateChange.mock.calls.at(-1)[0];
    await act(async () => listener("SIGNED_IN", { user: { id: "alice" } }));
    expect(clear).not.toHaveBeenCalled();
    await act(async () => listener("TOKEN_REFRESHED", { user: { id: "alice" } }));
    expect(clear).not.toHaveBeenCalled();
    await act(async () => listener("SIGNED_IN", { user: { id: "bob" } }));
    expect(clear).toHaveBeenCalledTimes(1);
  });
});
