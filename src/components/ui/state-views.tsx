import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/use-theme";
import { Button } from "./button";

export function LoadingView({ label = "Loading…" }: { label?: string }) {
  const { colors, typography } = useTheme();
  return (
    <View style={styles.center} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={colors.primary} />
      <Text style={[typography.caption, { color: colors.textMuted, marginTop: 12 }]}>{label}</Text>
    </View>
  );
}

interface MessageViewProps {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void };
  children?: ReactNode;
  testID?: string;
}

export function MessageView({ icon, title, message, action, children, testID }: MessageViewProps) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={[styles.center, { padding: spacing.xxl, gap: spacing.sm }]} testID={testID}>
      <View style={[styles.iconWrap, { backgroundColor: colors.primaryMuted }]}>
        <Ionicons name={icon} size={30} color={colors.primary} />
      </View>
      <Text style={[typography.heading, { color: colors.text, textAlign: "center" }]}>{title}</Text>
      {message ? (
        <Text style={[typography.body, { color: colors.textMuted, textAlign: "center" }]}>{message}</Text>
      ) : null}
      {action ? (
        <View style={{ marginTop: spacing.md }}>
          <Button label={action.label} onPress={action.onPress} variant="secondary" />
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <MessageView
      testID="error-view"
      icon="cloud-offline-outline"
      title="Couldn't load your tasks"
      message={message}
      action={onRetry ? { label: "Try again", onPress: onRetry } : undefined}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
});
