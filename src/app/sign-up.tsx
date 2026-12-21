import { zodResolver } from "@hookform/resolvers/zod";
import { Link, router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text, View } from "react-native";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { TextField } from "@/components/ui/text-field";
import { useAuth } from "@/features/auth/auth-provider";
import { AuthScreen } from "@/features/auth/components/auth-screen";
import { ResendConfirmation } from "@/features/auth/components/resend-confirmation";
import { useReturnToApp } from "@/features/auth/use-return-to-app";
import { PASSWORD_MIN, SignUpSchema, type SignUpValues } from "@/features/auth/validation";
import { errorMessage } from "@/lib/errors";
import { useTheme } from "@/theme/use-theme";

export default function SignUpScreen() {
  const { signUp } = useAuth();
  const { colors, spacing, typography } = useTheme();
  const [formError, setFormError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ kind: "sent" | "exists"; email: string } | null>(null);
  const {
    control,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({
    resolver: zodResolver(SignUpSchema),
    defaultValues: { email: "", password: "", confirmPassword: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await signUp(values);
      if (result.status === "confirmation_required") setOutcome({ kind: "sent", email: result.email });
      if (result.status === "already_registered") setOutcome({ kind: "exists", email: result.email });
    } catch (error) {
      setFormError(errorMessage(error));
    }
  });

  const goToSignIn = (email: string, from?: "confirm") =>
    router.replace({ pathname: "/sign-in", params: from ? { email, from } : { email } });

  // The confirmation link opens a web page, not the app. When the user switches back
  // from their mail app, take them to sign-in instead of leaving them on this screen.
  // If they haven't actually confirmed yet, sign-in says so and offers to resend.
  useReturnToApp(() => {
    if (outcome?.kind === "sent") goToSignIn(outcome.email, "confirm");
  }, outcome?.kind === "sent");
  const useDifferentEmail = () => {
    setOutcome(null);
    resetField("email");
    resetField("password");
    resetField("confirmPassword");
  };

  if (outcome?.kind === "exists") {
    return (
      <AuthScreen title="You already have an account" subtitle={`${outcome.email} is already registered.`}>
        <View style={{ gap: spacing.md }} testID="already-registered">
          <Banner tone="info">Sign in with your password to pick up where you left off.</Banner>
          <Button testID="go-to-sign-in" label="Sign in" onPress={() => goToSignIn(outcome.email)} fullWidth />
          <Button label="Use a different email" variant="ghost" onPress={useDifferentEmail} />
        </View>
      </AuthScreen>
    );
  }

  if (outcome?.kind === "sent") {
    return (
      <AuthScreen title="Check your email" subtitle={`We sent a confirmation link to ${outcome.email}.`}>
        <View style={{ gap: spacing.md }} testID="check-email">
          <Banner tone="info">
            Tap the link in the email to confirm your account, then come back to the app and sign in.
          </Banner>
          <Text style={[typography.caption, { color: colors.textMuted, textAlign: "center" }]}>
            Nothing yet? It can take a minute. Check your spam folder too.
          </Text>
          <ResendConfirmation email={outcome.email} justSent />
          <Button label="Go to sign in" onPress={() => goToSignIn(outcome.email)} fullWidth />
          <Button label="Use a different email" variant="ghost" onPress={useDifferentEmail} />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Create your account" subtitle="Organise your tasks and let AI do the typing.">
      <View style={{ gap: spacing.md }}>
        {formError ? (
          <Banner tone="error" testID="sign-up-error">
            {formError}
          </Banner>
        ) : null}
        <Controller
          control={control}
          name="email"
          render={({ field }) => (
            <TextField
              testID="email-input"
              label="Email"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.email?.message}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
            />
          )}
        />
        <Controller
          control={control}
          name="password"
          render={({ field }) => (
            <PasswordField
              testID="password-input"
              label="Password"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.password?.message}
              hint={`At least ${PASSWORD_MIN} characters.`}
              autoComplete="new-password"
              textContentType="newPassword"
            />
          )}
        />
        <Controller
          control={control}
          name="confirmPassword"
          render={({ field }) => (
            <PasswordField
              testID="confirm-password-input"
              label="Confirm password"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.confirmPassword?.message}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => onSubmit()}
            />
          )}
        />
        <Button testID="sign-up-submit" label="Create account" onPress={onSubmit} loading={isSubmitting} fullWidth />
      </View>
      <Text style={[typography.body, { color: colors.textMuted, textAlign: "center" }]}>
        Already have an account?{" "}
        <Link href="/sign-in" replace style={{ color: colors.primary, fontWeight: "600" }}>
          Sign in
        </Link>
      </Text>
    </AuthScreen>
  );
}
