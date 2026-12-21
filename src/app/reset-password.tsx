/**
 * Shown after opening a password-reset link (AuthProvider sets passwordRecovery).
 * The link already signed the user in; this sets the new password, then the
 * route guards take them to their tasks.
 */
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { View } from "react-native";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { useAuth } from "@/features/auth/auth-provider";
import { AuthScreen } from "@/features/auth/components/auth-screen";
import { NewPasswordSchema, type NewPasswordValues, PASSWORD_MIN } from "@/features/auth/validation";
import { errorMessage } from "@/lib/errors";
import { useTheme } from "@/theme/use-theme";

export default function ResetPasswordScreen() {
  const { session, updatePassword, finishPasswordRecovery } = useAuth();
  const { spacing } = useTheme();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordValues>({
    resolver: zodResolver(NewPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    try {
      await updatePassword(password);
      finishPasswordRecovery();
    } catch (error) {
      setFormError(errorMessage(error));
    }
  });

  return (
    <AuthScreen title="Choose a new password" subtitle={`For ${session?.user.email ?? "your account"}.`}>
      <View style={{ gap: spacing.md }}>
        {formError ? (
          <Banner tone="error" testID="new-password-error">
            {formError}
          </Banner>
        ) : null}
        <Controller
          control={control}
          name="password"
          render={({ field }) => (
            <PasswordField
              testID="new-password-input"
              label="New password"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.password?.message}
              hint={`At least ${PASSWORD_MIN} characters.`}
              autoComplete="new-password"
              textContentType="newPassword"
              autoFocus
            />
          )}
        />
        <Controller
          control={control}
          name="confirmPassword"
          render={({ field }) => (
            <PasswordField
              testID="new-password-confirm-input"
              label="Confirm new password"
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
        <Button
          testID="new-password-submit"
          label="Save password"
          onPress={onSubmit}
          loading={isSubmitting}
          fullWidth
        />
        <Button label="Skip for now" variant="ghost" onPress={finishPasswordRecovery} />
      </View>
    </AuthScreen>
  );
}
