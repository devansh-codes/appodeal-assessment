/**
 * Create/edit form. Validation mirrors the database constraints (shared zod
 * schema), so users see errors inline before any network call.
 */
import { zodResolver } from "@hookform/resolvers/zod";
import { LIMITS } from "@contract";
import { Controller, useForm } from "react-hook-form";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TextField } from "@/components/ui/text-field";
import { useTheme } from "@/theme/use-theme";
import { PRIORITY_LABELS, STATUS_LABELS } from "../types";
import { type TaskFormOutput, TaskFormSchema, type TaskFormValues } from "../validation";
import { DueDateField } from "./due-date-field";

interface TaskFormProps {
  defaultValues: TaskFormValues;
  submitLabel: string;
  onSubmit: (values: TaskFormOutput) => Promise<void> | void;
  showStatus?: boolean;
}

export function TaskForm({ defaultValues, submitLabel, onSubmit, showStatus = false }: TaskFormProps) {
  const { colors, spacing, typography } = useTheme();
  const fieldLabel = (text: string) => <Text style={[typography.caption, { color: colors.textMuted }]}>{text}</Text>;
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<TaskFormValues, unknown, TaskFormOutput>({
    resolver: zodResolver(TaskFormSchema),
    defaultValues,
    mode: "onTouched",
  });

  return (
    <View style={{ gap: spacing.lg }}>
      <Controller
        control={control}
        name="title"
        render={({ field }) => (
          <TextField
            testID="task-title-input"
            label="Title"
            placeholder="What needs to be done?"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.title?.message}
            maxLength={LIMITS.titleMax + 20}
            maxLengthCounter={LIMITS.titleMax}
            returnKeyType="next"
            autoFocus={!defaultValues.title}
          />
        )}
      />
      <Controller
        control={control}
        name="description"
        render={({ field }) => (
          <TextField
            testID="task-description-input"
            label="Description (optional)"
            placeholder="Add details, links or context"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.description?.message}
            multiline
            maxLengthCounter={LIMITS.descriptionMax}
          />
        )}
      />
      <Controller
        control={control}
        name="priority"
        render={({ field }) => (
          <View style={{ gap: spacing.xs }}>
            {fieldLabel("Priority")}
            <SegmentedControl
              testID="task-priority"
              accessibilityLabel="Priority"
              value={field.value}
              onChange={field.onChange}
              options={(["low", "medium", "high"] as const).map((p) => ({
                value: p,
                label: PRIORITY_LABELS[p],
                color: colors.priority[p],
              }))}
            />
          </View>
        )}
      />
      {showStatus ? (
        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <View style={{ gap: spacing.xs }}>
              {fieldLabel("Status")}
              <SegmentedControl
                testID="task-status"
                accessibilityLabel="Status"
                value={field.value}
                onChange={field.onChange}
                options={(["todo", "in_progress", "done"] as const).map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
              />
            </View>
          )}
        />
      ) : null}
      <Controller
        control={control}
        name="due_date"
        render={({ field }) => <DueDateField testID="task-due" value={field.value} onChange={field.onChange} />}
      />
      <Button
        testID="task-submit"
        label={submitLabel}
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
        disabled={showStatus && !isDirty}
        fullWidth
      />
    </View>
  );
}
