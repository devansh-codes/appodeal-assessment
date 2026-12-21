import { AuthError } from "@supabase/supabase-js";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "@/features/auth/auth-provider";
import { AppError, toAuthError } from "@/lib/errors";
import ForgotPasswordScreen from "../forgot-password";
import ResetPasswordScreen from "../reset-password";
import SignInScreen from "../sign-in";
import SignUpScreen from "../sign-up";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/features/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), push: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

const auth = {
  session: { user: { email: "dev@example.com" } },
  requestPasswordReset: jest.fn(),
  updatePassword: jest.fn(),
  finishPasswordRecovery: jest.fn(),
  signIn: jest.fn(),
  signUp: jest.fn(),
  resendConfirmation: jest.fn(),
  clearLinkError: jest.fn(),
  linkError: null,
};
(useAuth as jest.Mock).mockReturnValue(auth);

beforeEach(() => {
  jest.clearAllMocks();
  (useLocalSearchParams as jest.Mock).mockReturnValue({});
});

async function fillSignUp(email = "dev@example.com") {
  await fireEvent.changeText(screen.getByTestId("email-input"), email);
  await fireEvent.changeText(screen.getByTestId("password-input"), "password123");
  await fireEvent.changeText(screen.getByTestId("confirm-password-input"), "password123");
  await fireEvent.press(screen.getByTestId("sign-up-submit"));
}

describe("SignUpScreen", () => {
  it("tells people with an existing account to sign in, with their email filled in", async () => {
    auth.signUp.mockResolvedValue({ status: "already_registered", email: "dev@example.com" });
    await render(<SignUpScreen />);
    await fillSignUp();

    await screen.findByText("You already have an account");
    await fireEvent.press(screen.getByTestId("go-to-sign-in"));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/sign-in", params: { email: "dev@example.com" } });
  });

  it("shows the check-email screen with a resend button that waits out the cooldown", async () => {
    auth.signUp.mockResolvedValue({ status: "confirmation_required", email: "dev@example.com" });
    await render(<SignUpScreen />);
    await fillSignUp();

    await screen.findByText("Check your email");
    expect(screen.getByTestId("resend-confirmation")).toBeDisabled();
    expect(screen.getByText(/Resend email in \d+s/)).toBeTruthy();
  });

  it("goes to sign-in when the user comes back from confirming in their mail app", async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    const spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      listeners.push(listener as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    auth.signUp.mockResolvedValue({ status: "confirmation_required", email: "dev@example.com" });
    await render(<SignUpScreen />);
    await fillSignUp();
    await screen.findByText("Check your email");

    const emit = (state: AppStateStatus) => act(() => listeners.forEach((l) => l(state)));
    // Control Center or a system alert alone doesn't count as leaving the app.
    await emit("inactive");
    await emit("active");
    expect(router.replace).not.toHaveBeenCalled();

    await emit("background");
    await emit("active");
    expect(router.replace).toHaveBeenCalledWith({
      pathname: "/sign-in",
      params: { email: "dev@example.com", from: "confirm" },
    });
    spy.mockRestore();
  });

  it("lets people start over with a different email", async () => {
    auth.signUp.mockResolvedValue({ status: "already_registered", email: "dev@example.com" });
    await render(<SignUpScreen />);
    await fillSignUp();
    await fireEvent.press(await screen.findByText("Use a different email"));
    expect(screen.getByText("Create your account")).toBeTruthy();
    expect(screen.getByTestId("email-input").props.value).toBe("");
  });
});

describe("SignInScreen", () => {
  it("welcomes people back after confirming their email", async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ email: "dev@example.com", from: "confirm" });
    await render(<SignInScreen />);
    expect(screen.getByTestId("sign-in-confirmed")).toBeTruthy();
    expect(screen.getByTestId("email-input").props.value).toBe("dev@example.com");
  });

  it("pre-fills the email when coming from sign-up", async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ email: "dev@example.com" });
    await render(<SignInScreen />);
    expect(screen.getByTestId("email-input").props.value).toBe("dev@example.com");
  });

  it("offers to resend the confirmation email when the account is not confirmed yet", async () => {
    auth.signIn.mockRejectedValue(toAuthError(new AuthError("Email not confirmed", 400, "email_not_confirmed")));
    auth.resendConfirmation.mockResolvedValue(undefined);
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId("email-input"), "dev@example.com");
    await fireEvent.changeText(screen.getByTestId("password-input"), "password123");
    await fireEvent.press(screen.getByTestId("sign-in-submit"));

    await fireEvent.press(await screen.findByTestId("resend-confirmation"));
    await waitFor(() => expect(auth.resendConfirmation).toHaveBeenCalledWith("dev@example.com"));
    expect(await screen.findByText(/Sent! Check dev@example.com/)).toBeTruthy();
    expect(screen.getByTestId("resend-confirmation")).toBeDisabled();
  });

  it("explains a rate-limited resend", async () => {
    auth.signIn.mockRejectedValue(new AppError("AUTH_EMAIL_NOT_CONFIRMED", "Please confirm your email address first."));
    auth.resendConfirmation.mockRejectedValue(
      new AppError("AUTH_RATE_LIMITED", "Too many attempts. Please wait a minute and try again."),
    );
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId("email-input"), "dev@example.com");
    await fireEvent.changeText(screen.getByTestId("password-input"), "password123");
    await fireEvent.press(screen.getByTestId("sign-in-submit"));
    await fireEvent.press(await screen.findByTestId("resend-confirmation"));
    expect(await screen.findByText(/Too many attempts/)).toBeTruthy();
  });

  it("does not offer a resend for a wrong password", async () => {
    auth.signIn.mockRejectedValue(new AppError("AUTH_INVALID_CREDENTIALS", "Incorrect email or password."));
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId("email-input"), "dev@example.com");
    await fireEvent.changeText(screen.getByTestId("password-input"), "password123");
    await fireEvent.press(screen.getByTestId("sign-in-submit"));
    await screen.findByText("Incorrect email or password.");
    expect(screen.queryByTestId("resend-confirmation")).toBeNull();
  });
});

describe("Password reset", () => {
  it("links from sign-in to the reset screen, carrying the typed email", async () => {
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId("email-input"), "dev@example.com");
    await fireEvent.press(screen.getByTestId("forgot-password"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/forgot-password", params: { email: "dev@example.com" } });
  });

  it("toggles password visibility from inside the field", async () => {
    await render(<SignInScreen />);
    expect(screen.getByTestId("password-input").props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByTestId("password-input-visibility"));
    expect(screen.getByTestId("password-input").props.secureTextEntry).toBe(false);
  });

  it("sends a reset link and confirms without revealing whether the account exists", async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ email: "dev@example.com" });
    auth.requestPasswordReset.mockResolvedValue(undefined);
    await render(<ForgotPasswordScreen />);
    await fireEvent.press(screen.getByTestId("reset-submit"));
    await waitFor(() => expect(auth.requestPasswordReset).toHaveBeenCalledWith("dev@example.com"));
    expect(await screen.findByText(/If dev@example.com has an account/)).toBeOnTheScreen();
    expect(screen.getByTestId("reset-resend")).toBeDisabled(); // cooldown
  });

  it("validates the email before sending", async () => {
    await render(<ForgotPasswordScreen />);
    await fireEvent.changeText(screen.getByTestId("reset-email-input"), "not-an-email");
    await fireEvent.press(screen.getByTestId("reset-submit"));
    expect(await screen.findByText("Enter a valid email address.")).toBeOnTheScreen();
    expect(auth.requestPasswordReset).not.toHaveBeenCalled();
  });

  it("saves a new password, then lets the user into the app", async () => {
    auth.updatePassword.mockResolvedValue(undefined);
    await render(<ResetPasswordScreen />);
    await fireEvent.changeText(screen.getByTestId("new-password-input"), "brand-new-pass");
    await fireEvent.changeText(screen.getByTestId("new-password-confirm-input"), "brand-new-pass");
    await fireEvent.press(screen.getByTestId("new-password-submit"));
    await waitFor(() => expect(auth.updatePassword).toHaveBeenCalledWith("brand-new-pass"));
    expect(auth.finishPasswordRecovery).toHaveBeenCalled();
  });

  it("rejects mismatched new passwords", async () => {
    await render(<ResetPasswordScreen />);
    await fireEvent.changeText(screen.getByTestId("new-password-input"), "brand-new-pass");
    await fireEvent.changeText(screen.getByTestId("new-password-confirm-input"), "different-pass");
    await fireEvent.press(screen.getByTestId("new-password-submit"));
    expect(await screen.findByText("Passwords don't match.")).toBeOnTheScreen();
    expect(auth.updatePassword).not.toHaveBeenCalled();
  });
});
