import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/use-theme";

type Tone = "error" | "warning" | "info" | "success";

interface BannerProps {
  tone: Tone;
  title?: string;
  children: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  testID?: string;
}

const ICONS = {
  error: "alert-circle",
  warning: "warning",
  info: "information-circle",
  success: "checkmark-circle",
} as const;

export function Banner({ tone, title, children, actionLabel, onAction, onDismiss, testID }: BannerProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const palette = {
    error: { bg: colors.dangerMuted, fg: colors.danger },
    warning: { bg: colors.warningMuted, fg: colors.warning },
    info: { bg: colors.primaryMuted, fg: colors.primary },
    success: { bg: colors.successMuted, fg: colors.success },
  }[tone];

  return (
    <View
      testID={testID}
      accessibilityRole={tone === "error" ? "alert" : "summary"}
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        { backgroundColor: palette.bg, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
      ]}
    >
      <Ionicons name={ICONS[tone]} size={20} color={palette.fg} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text style={[typography.bodyStrong, { color: palette.fg }]}>{title}</Text> : null}
        {typeof children === "string" ? (
          <Text style={[typography.caption, { color: colors.text }]}>{children}</Text>
        ) : (
          children
        )}
        {actionLabel && onAction ? (
          <Pressable
            onPress={onAction}
            accessibilityRole="button"
            hitSlop={8}
            style={{ marginTop: 6, alignSelf: "flex-start" }}
          >
            <Text style={[typography.caption, { color: palette.fg, fontWeight: "700" }]}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
      {onDismiss ? (
        <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={10}>
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ container: { flexDirection: "row", alignItems: "flex-start" } });
