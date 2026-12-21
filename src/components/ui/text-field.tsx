import { type ComponentRef, forwardRef, type ReactNode, useState } from "react";
import { StyleSheet, Text, TextInput, type TextInputProps, View } from "react-native";
import { useTheme } from "@/theme/use-theme";

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
  hint?: string;
  /** Shows "used / max" under the field. */
  maxLengthCounter?: number;
  /** Rendered inside the field on the right, e.g. a show-password toggle. */
  accessory?: ReactNode;
}

export type TextInputRef = ComponentRef<typeof TextInput>;

export const TextField = forwardRef<TextInputRef, TextFieldProps>(function TextField(
  { label, error, hint, maxLengthCounter, accessory, style, multiline, value, onFocus, onBlur, ...rest },
  ref,
) {
  const { colors, radius, spacing, typography } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.primary : colors.border;
  const length = value?.length ?? 0;

  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <View style={styles.inputWrap}>
        <TextInput
          ref={ref}
          value={value}
          multiline={multiline}
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            typography.body,
            styles.input,
            {
              color: colors.text,
              backgroundColor: colors.surface,
              borderColor,
              borderRadius: radius.md,
              paddingHorizontal: spacing.md,
              minHeight: multiline ? 110 : 48,
              textAlignVertical: multiline ? "top" : "center",
              paddingTop: multiline ? spacing.md : undefined,
              paddingRight: accessory ? 48 : spacing.md,
            },
            style,
          ]}
          {...rest}
        />
        {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
      </View>
      <View style={styles.footer}>
        <Text
          style={[typography.small, { color: error ? colors.danger : colors.textSubtle, flex: 1 }]}
          accessibilityLiveRegion={error ? "polite" : "none"}
        >
          {error ?? hint ?? ""}
        </Text>
        {maxLengthCounter ? (
          <Text style={[typography.small, { color: length > maxLengthCounter ? colors.danger : colors.textSubtle }]}>
            {length}/{maxLengthCounter}
          </Text>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  input: { borderWidth: 1 },
  inputWrap: { position: "relative", justifyContent: "center" },
  accessory: { position: "absolute", right: 6, top: 0, bottom: 0, justifyContent: "center" },
  footer: { flexDirection: "row", minHeight: 16, gap: 8 },
});
