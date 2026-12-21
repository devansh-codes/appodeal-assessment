import { LIMITS } from "@contract";
import { memo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "@/components/ui/icon-button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DueDateField } from "@/features/tasks/components/due-date-field";
import { PRIORITY_LABELS } from "@/features/tasks/types";
import { useTheme } from "@/theme/use-theme";
import type { DraftTask } from "../drafts";

interface DraftCardProps {
  draft: DraftTask;
  index: number;
  error?: string;
  onChange: (patch: Partial<Omit<DraftTask, "key">>) => void;
  onToggle: () => void;
  onRemove: () => void;
}

export const DraftCard = memo(function DraftCard({
  draft,
  index,
  error,
  onChange,
  onToggle,
  onRemove,
}: DraftCardProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const [showDescription, setShowDescription] = useState(draft.description.length > 0);
  const muted = !draft.included;

  return (
    <View
      testID={`draft-${index}`}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          padding: spacing.lg,
          gap: spacing.md,
          borderColor: error ? colors.danger : colors.border,
          opacity: muted ? 0.55 : 1,
        },
      ]}
    >
      <View style={styles.header}>
        <Checkbox
          checked={draft.included}
          onToggle={onToggle}
          label={draft.included ? `Exclude task ${index + 1}` : `Include task ${index + 1}`}
          testID={`draft-${index}-include`}
        />
        <TextInput
          testID={`draft-${index}-title`}
          value={draft.title}
          onChangeText={(title) => onChange({ title })}
          placeholder="Task title"
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={`Title of task ${index + 1}`}
          maxLength={LIMITS.titleMax + 20}
          multiline
          style={[typography.bodyStrong, { flex: 1, color: colors.text, paddingVertical: 2 }]}
        />
        <IconButton
          icon="trash-outline"
          label={`Remove task ${index + 1}`}
          color={colors.textSubtle}
          onPress={onRemove}
          testID={`draft-${index}-remove`}
        />
      </View>

      {error ? (
        <Text style={[typography.small, { color: colors.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      {draft.included ? (
        <>
          <SegmentedControl
            testID={`draft-${index}-priority`}
            accessibilityLabel={`Priority of task ${index + 1}`}
            value={draft.priority}
            onChange={(priority) => onChange({ priority })}
            options={(["low", "medium", "high"] as const).map((p) => ({
              value: p,
              label: PRIORITY_LABELS[p],
              color: colors.priority[p],
            }))}
          />
          <DueDateField
            compact
            value={draft.due_date}
            phrase={draft.due_phrase}
            onChange={(due_date) => onChange({ due_date })}
            testID={`draft-${index}-due`}
          />

          {showDescription ? (
            <TextInput
              testID={`draft-${index}-description`}
              value={draft.description}
              onChangeText={(description) => onChange({ description })}
              placeholder="Details (optional)"
              placeholderTextColor={colors.textSubtle}
              accessibilityLabel={`Description of task ${index + 1}`}
              multiline
              style={[
                typography.caption,
                styles.description,
                { color: colors.text, backgroundColor: colors.surfaceMuted, borderRadius: radius.sm },
              ]}
            />
          ) : (
            <Pressable onPress={() => setShowDescription(true)} accessibilityRole="button" hitSlop={6}>
              <Text style={[typography.caption, { color: colors.primary }]}>+ Add details</Text>
            </Pressable>
          )}

          {draft.source_quote ? (
            <Text style={[typography.small, { color: colors.textSubtle, fontStyle: "italic" }]} numberOfLines={2}>
              From your notes: “{draft.source_quote}”
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  description: { padding: 10, minHeight: 60, textAlignVertical: "top" },
});
