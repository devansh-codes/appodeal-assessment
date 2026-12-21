import { Ionicons } from "@expo/vector-icons";
import { type ComponentProps, useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/use-theme";

interface ToastProps {
  message: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

/**
 * A short-lived confirmation pinned above the bottom action bar ("Task completed · Undo").
 * The caller owns visibility and timing; this only renders and fades in.
 */
export function Toast({ message, icon = "checkmark-circle", actionLabel, onAction, testID }: ToastProps) {
  const { colors, radius, spacing, typography, dark } = useTheme();
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [opacity]);

  // Inverted surface, as on iOS and Material snackbars: readable over any content.
  const bg = dark ? colors.surfaceMuted : colors.text;
  const fg = dark ? colors.text : colors.background;

  return (
    <Animated.View
      testID={testID}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[
        styles.toast,
        {
          opacity,
          backgroundColor: bg,
          borderRadius: radius.md,
          paddingHorizontal: spacing.md,
          gap: spacing.sm,
          transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
        },
      ]}
    >
      <Ionicons name={icon} size={18} color={colors.success} />
      <Text style={[typography.body, { color: fg, flex: 1 }]} numberOfLines={2}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          hitSlop={10}
          testID={testID ? `${testID}-action` : undefined}
        >
          <View style={{ paddingVertical: 6, paddingHorizontal: 4 }}>
            <Text style={[typography.bodyStrong, { color: dark ? colors.primary : "#A5B4FC" }]}>{actionLabel}</Text>
          </View>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
