import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Checkbox } from "@/components/ui/checkbox";
import { useTheme } from "@/theme/use-theme";
import { describeDueDate } from "../dates";
import type { Task } from "../types";
import { PriorityBadge } from "./priority-badge";

interface TaskRowProps {
  task: Task;
  today: string;
  onToggle: (task: Task) => void;
  onPress: (task: Task) => void;
}

export const TaskRow = memo(function TaskRow({ task, today, onToggle, onPress }: TaskRowProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const done = task.status === "done";
  const due = task.due_date ? describeDueDate(task.due_date, today) : null;
  const dueColor = done
    ? colors.textSubtle
    : due?.tone === "overdue"
      ? colors.danger
      : due?.tone === "soon"
        ? colors.warning
        : colors.textMuted;

  return (
    <Pressable
      testID={`task-row-${task.id}`}
      onPress={() => onPress(task)}
      accessibilityRole="button"
      accessibilityLabel={`${task.title}${done ? ", completed" : ""}${due ? `, due ${due.label}` : ""}`}
      accessibilityHint="Opens the task to edit"
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderRadius: radius.md,
          padding: spacing.md,
          gap: spacing.md,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Checkbox
        round
        checked={done}
        onToggle={() => onToggle(task)}
        label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
        color={colors.success}
        testID={`task-toggle-${task.id}`}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <Text
          numberOfLines={2}
          style={[
            typography.body,
            { color: done ? colors.textSubtle : colors.text, textDecorationLine: done ? "line-through" : "none" },
          ]}
        >
          {task.title}
        </Text>
        {task.description && !done ? (
          <Text numberOfLines={1} style={[typography.caption, { color: colors.textMuted }]}>
            {task.description}
          </Text>
        ) : null}
        <View style={styles.meta}>
          {!done ? <PriorityBadge priority={task.priority} /> : null}
          {task.status === "in_progress" ? (
            <View style={[styles.pill, { backgroundColor: colors.primaryMuted, borderRadius: radius.pill }]}>
              <Text style={[typography.small, { color: colors.primary }]}>In progress</Text>
            </View>
          ) : null}
          {due ? (
            <View style={styles.metaItem}>
              <Ionicons name="calendar-outline" size={12} color={dueColor} />
              <Text style={[typography.small, { color: dueColor }]}>{due.label}</Text>
            </View>
          ) : null}
          {task.source === "ai" ? (
            <View style={styles.metaItem} accessibilityLabel="Created with AI">
              <Ionicons name="sparkles" size={12} color={colors.textSubtle} />
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start" },
  meta: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  pill: { paddingHorizontal: 8, paddingVertical: 2 },
});
