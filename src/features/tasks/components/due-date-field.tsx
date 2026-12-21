/**
 * Due date picker: quick chips for the common cases plus the native
 * calendar for anything else (dialog on Android, inline sheet on iOS).
 */
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/theme/use-theme";
import { addDaysIso, describeDueDate, formatWeekdayDate, fromIsoDate, todayIso, toIsoDate } from "../dates";

interface DueDateFieldProps {
  value: string | null;
  onChange: (value: string | null) => void;
  /** Optional source phrase, e.g. "by Friday" from AI extraction. */
  phrase?: string | null;
  compact?: boolean;
  testID?: string;
}

export function DueDateField({ value, onChange, phrase, compact = false, testID }: DueDateFieldProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const [iosPickerOpen, setIosPickerOpen] = useState(false);
  const [iosDraft, setIosDraft] = useState<Date>(new Date());
  const today = todayIso();
  const tomorrow = addDaysIso(today, 1);

  const openPicker = () => {
    const initial = value ? fromIsoDate(value) : new Date();
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: initial,
        mode: "date",
        onChange: (event, date) => {
          if (event.type === "set" && date) onChange(toIsoDate(date));
        },
      });
    } else {
      setIosDraft(initial);
      setIosPickerOpen(true);
    }
  };

  const chips: { key: string; label: string; selected: boolean; onPress: () => void }[] = [
    { key: "none", label: "None", selected: value === null, onPress: () => onChange(null) },
    { key: "today", label: "Today", selected: value === today, onPress: () => onChange(today) },
    { key: "tomorrow", label: "Tomorrow", selected: value === tomorrow, onPress: () => onChange(tomorrow) },
  ];
  const custom = value !== null && value !== today && value !== tomorrow;

  return (
    <View style={{ gap: spacing.xs }} testID={testID}>
      {!compact ? <Text style={[typography.caption, { color: colors.textMuted }]}>Due date</Text> : null}
      <View style={styles.chips}>
        {chips.map((chip) => (
          <Chip
            key={chip.key}
            label={chip.label}
            selected={chip.selected}
            onPress={chip.onPress}
            testID={`${testID}-${chip.key}`}
          />
        ))}
        {/* Web has no native picker, but a custom date (e.g. from AI) is still shown as selected. */}
        {Platform.OS !== "web" || custom ? (
          <Chip
            label={custom ? describeDueDate(value, today).label.replace(/^Overdue · /, "") : "Pick date"}
            icon="calendar-outline"
            selected={custom}
            onPress={openPicker}
            testID={`${testID}-pick`}
          />
        ) : null}
      </View>
      {phrase && value ? (
        <Text style={[typography.small, { color: colors.textSubtle }]}>
          From “{phrase}” → {formatWeekdayDate(value, today)}
        </Text>
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal visible={iosPickerOpen} transparent animationType="slide" onRequestClose={() => setIosPickerOpen(false)}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setIosPickerOpen(false)}
            accessibilityLabel="Close date picker"
          />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderTopLeftRadius: radius.lg,
                borderTopRightRadius: radius.lg,
                padding: spacing.lg,
              },
            ]}
          >
            <DateTimePicker value={iosDraft} mode="date" display="inline" onChange={(_e, d) => d && setIosDraft(d)} />
            <Button
              label="Set date"
              onPress={() => {
                onChange(toIsoDate(iosDraft));
                setIosPickerOpen(false);
              }}
              fullWidth
            />
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
  icon,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: "calendar-outline";
  testID?: string;
}) {
  const { colors, radius, typography } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      style={({ pressed }) => [
        styles.chip,
        {
          borderRadius: radius.pill,
          backgroundColor: selected ? colors.primaryMuted : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      {icon ? <Ionicons name={icon} size={14} color={selected ? colors.primary : colors.textMuted} /> : null}
      <Text style={[typography.caption, { color: selected ? colors.primary : colors.textMuted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { gap: 12, paddingBottom: 36 },
});
