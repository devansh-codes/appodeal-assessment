import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/theme/use-theme";

interface Props {
  children: ReactNode;
  /** Pinned below the scrolling content (e.g. a save bar). It stays above the keyboard. */
  footer?: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Scrolling body for screens under a native header.
 *
 * On iOS 26 the navigation bar is translucent and content extends beneath it.
 * contentInsetAdjustmentBehavior="automatic" lets UIKit inset the content by the
 * header (and modal sheet) height, so the first line is never hidden; content
 * still scrolls under the glass. Android lays content out below its opaque
 * header, so the prop is a no-op there.
 */
export function ScreenScrollView({ children, footer, contentContainerStyle, testID }: Props) {
  const { colors, spacing } = useTheme();
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        testID={testID}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[{ padding: spacing.lg, gap: spacing.lg }, contentContainerStyle]}
      >
        {children}
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  );
}
