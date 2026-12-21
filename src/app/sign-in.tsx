import { zodResolver } from "@hookform/resolvers/zod";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text, View } from "react-native";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { TextField, type TextInputRef } from "@/components/ui/text-field";
import { useAuth } from "@/features/auth/auth-provider";
import { AuthScreen } from "@/features/auth/components/auth-screen";
import { ResendConfirmation } from "@/features/auth/components/resend-confirmation";
import { SignInSchema, type SignInValues } from "@/features/auth/validation";
import { toAppError } from "@/lib/errors";
import { useTheme } from "@/theme/use-theme";

export default function SignInScreen() {
  const { signIn, linkError, clearLinkError } = useAuth();
  const { colors, spacing, typography } = useTheme();
  // Arriving from sign-up pre-fills the email; `from=confirm` means the user just
  // came back from confirming it in their mail app.
  const { email: emailParam, from } = useLocalSearchParams<{ email?: string; from?: string }>();
  const [formError, setFormError] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const passwordRef = useRef<TextInputRef>(null);
  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(SignInSchema),
    defaultValues: { email: emailParam ?? "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setUnconfirmedEmail(null);
    clearLinkError();
    try {
      await signIn(values);
      // On success the route guards switch to the app automatically.
    } catch (error) {
      const appError = toAppError(error);
      setFormError(appError.message);
      if (appError.code === "AUTH_EMAIL_NOT_CONFIRMED") setUnconfirmedEmail(values.email.trim());
    }
  });

  return (
    <AuthScreen title="Welcome back" subtitle="Sign in to see your tasks.">
      <View style={{ gap: spacing.md }}>
        {from === "confirm" && !formError && !linkError ? (
          <Banner tone="success" testID="sign-in-confirmed">
            Confirmed your email? Sign in to get started.
          </Banner>
        ) : null}
        {linkError && !formError ? (
          <Banner tone="info" testID="sign-in-link-error">
            {linkError}
          </Banner>
        ) : null}
        {formError ? (
          <Banner tone="error" testID="sign-in-error">
            {formError}
          </Banner>
        ) : null}
        {unconfirmedEmail ? <ResendConfirmation email={unconfirmedEmail} variant="primary" /> : null}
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
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
          )}
        />
        <Controller
          control={control}
          name="password"
          render={({ field }) => (
            <PasswordField
              ref={passwordRef}
              testID="password-input"
              label="Password"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.password?.message}
              autoComplete="current-password"
              textContentType="password"
              autoFocus={!!emailParam}
              returnKeyType="go"
              onSubmitEditing={() => onSubmit()}
            />
          )}
        />
        <Text
          testID="forgot-password"
          accessibilityRole="link"
          onPress={() => router.push({ pathname: "/forgot-password", params: { email: getValues("email") } })}
          style={[typography.caption, { color: colors.primary, alignSelf: "flex-end", marginTop: -spacing.sm }]}
        >
          Forgot password?
        </Text>
        <Button testID="sign-in-submit" label="Sign in" onPress={onSubmit} loading={isSubmitting} fullWidth />
      </View>
      <Text style={[typography.body, { color: colors.textMuted, textAlign: "center" }]}>
        New here?{" "}
        <Link href="/sign-up" replace style={{ color: colors.primary, fontWeight: "600" }}>
          Create an account
        </Link>
      </Text>
    </AuthScreen>
  );
}
