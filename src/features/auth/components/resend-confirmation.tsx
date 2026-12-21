import { useState } from "react";
import { View } from "react-native";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { toAppError } from "@/lib/errors";
import { useTheme } from "@/theme/use-theme";
import { useAuth } from "../auth-provider";
import { useCooldown } from "../use-cooldown";

/** Supabase accepts one confirmation email per address per minute. */
export const RESEND_COOLDOWN_SECONDS = 60;

interface Props {
  email: string;
  /** True right after an email was sent, so the first resend waits out the cooldown. */
  justSent?: boolean;
  variant?: "primary" | "secondary";
}

export function ResendConfirmation({ email, justSent = false, variant = "secondary" }: Props) {
  const { resendConfirmation } = useAuth();
  const { spacing } = useTheme();
  const cooldown = useCooldown(justSent ? RESEND_COOLDOWN_SECONDS : 0);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const resend = async () => {
    setSending(true);
    setStatus(null);
    try {
      await resendConfirmation(email);
      setStatus({ tone: "success", message: `Sent! Check ${email}, including your spam folder.` });
      cooldown.start(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      const appError = toAppError(error);
      setStatus({ tone: "error", message: appError.message });
      if (appError.code === "AUTH_RATE_LIMITED") cooldown.start(RESEND_COOLDOWN_SECONDS);
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      {status ? (
        <Banner tone={status.tone} testID="resend-status">
          {status.message}
        </Banner>
      ) : null}
      <Button
        testID="resend-confirmation"
        label={cooldown.active ? `Resend email in ${cooldown.remaining}s` : "Resend confirmation email"}
        variant={variant}
        onPress={() => void resend()}
        loading={sending}
        disabled={cooldown.active}
        fullWidth
      />
    </View>
  );
}
