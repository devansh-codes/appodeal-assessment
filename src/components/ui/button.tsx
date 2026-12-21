import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/use-theme";

type Variant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: ComponentProps<typeof Ionicons>["name"];
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  testID?: string;
  accessibilityHint?: string;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  testID,
  accessibilityHint,
}: ButtonProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const inactive = disabled || loading;
  // Disabled reads as "not available yet" (neutral), not as a faded call to action.
  const showDisabled = disabled && !loading;

  const palette: Record<Variant, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.primaryFill, fg: colors.primaryText, border: colors.primaryFill },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.border },
    ghost: { bg: "transparent", fg: colors.primary, border: "transparent" },
    danger: { bg: colors.dangerMuted, fg: colors.danger, border: colors.dangerMuted },
  };
  const disabledPalette = {
    bg: variant === "ghost" ? "transparent" : colors.surfaceMuted,
    fg: colors.textSubtle,
    border: variant === "ghost" ? "transparent" : colors.surfaceMuted,
  };
  const { bg, fg, border } = showDisabled ? disabledPalette : palette[variant];

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: bg,
          borderColor: border,
          borderRadius: radius.md,
          paddingHorizontal: spacing.lg,
          opacity: loading ? 0.85 : pressed ? 0.8 : 1,
          alignSelf: fullWidth ? "stretch" : "auto",
        },
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator color={fg} size="small" />
        ) : icon ? (
          <Ionicons name={icon} size={18} color={fg} />
        ) : null}
        <Text style={[typography.bodyStrong, { color: fg }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 48, borderWidth: 1, justifyContent: "center" },
  content: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});
