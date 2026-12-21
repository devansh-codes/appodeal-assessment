import { zodResolver } from "@hookform/resolvers/zod";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text, View } from "react-native";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { useAuth } from "@/features/auth/auth-provider";
import { AuthScreen } from "@/features/auth/components/auth-screen";
import { useCooldown } from "@/features/auth/use-cooldown";
import { ForgotPasswordSchema, type ForgotPasswordValues } from "@/features/auth/validation";
import { toAppError } from "@/lib/errors";
import { useTheme } from "@/theme/use-theme";

const COOLDOWN_SECONDS = 60;

export default function ForgotPasswordScreen() {
  const { requestPasswordReset } = useAuth();
  const { colors, spacing, typography } = useTheme();
  const { email: emailParam } = useLocalSearchParams<{ email?: string }>();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const cooldown = useCooldown();
  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(ForgotPasswordSchema),
    defaultValues: { email: emailParam ?? "" },
  });

  const send = async ({ email }: ForgotPasswordValues) => {
    setFormError(null);
    try {
      await requestPasswordReset(email);
      setSentTo(email);
      cooldown.start(COOLDOWN_SECONDS);
    } catch (error) {
      const appError = toAppError(error);
      setFormError(appError.message);
      if (appError.code === "AUTH_RATE_LIMITED") cooldown.start(COOLDOWN_SECONDS);
    }
  };
  const onSubmit = handleSubmit(send);
  const backToSignIn = () => router.replace({ pathname: "/sign-in", params: { email: sentTo ?? getValues("email") } });

  if (sentTo) {
    return (
      <AuthScreen
        title="Check your email"
        subtitle={`If ${sentTo} has an account, we sent it a link to reset the password.`}
      >
        <View style={{ gap: spacing.md }} testID="reset-sent">
          <Banner tone="info">
            Open the link on this phone to choose a new password. It works once and expires in an hour.
          </Banner>
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <Button
            testID="reset-resend"
            label={cooldown.active ? `Resend link in ${cooldown.remaining}s` : "Resend link"}
            variant="secondary"
            onPress={() => void send({ email: sentTo })}
            disabled={cooldown.active}
            fullWidth
          />
          <Button label="Back to sign in" onPress={backToSignIn} fullWidth />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Reset your password" subtitle="Enter your email and we’ll send you a link to choose a new one.">
      <View style={{ gap: spacing.md }}>
        {formError ? (
          <Banner tone="error" testID="reset-error">
            {formError}
          </Banner>
        ) : null}
        <Controller
          control={control}
          name="email"
          render={({ field }) => (
            <TextField
              testID="reset-email-input"
              label="Email"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.email?.message}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="send"
              autoFocus={!emailParam}
              onSubmitEditing={() => onSubmit()}
            />
          )}
        />
        <Button testID="reset-submit" label="Send reset link" onPress={onSubmit} loading={isSubmitting} fullWidth />
      </View>
      <Text style={[typography.body, { color: colors.textMuted, textAlign: "center" }]} onPress={backToSignIn}>
        Remembered it? <Text style={{ color: colors.primary, fontWeight: "600" }}>Back to sign in</Text>
      </Text>
    </AuthScreen>
  );
}
