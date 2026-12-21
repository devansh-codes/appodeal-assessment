import type { TaskPriority } from "@contract";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/use-theme";
import { PRIORITY_LABELS } from "../types";

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const { colors, typography } = useTheme();
  const color = colors.priority[priority];
  return (
    <View style={styles.row} accessibilityLabel={`${PRIORITY_LABELS[priority]} priority`}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[typography.small, { color: colors.textMuted }]}>{PRIORITY_LABELS[priority]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
