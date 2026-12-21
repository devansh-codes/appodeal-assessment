/**
 * Step 2 of AI extraction: review, edit, include/exclude and save.
 * Nothing reaches the database until the user confirms here, and the save
 * is a single atomic insert.
 */
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ScreenScrollView } from "@/components/ui/screen-scroll-view";
import { DraftCard } from "@/features/extraction/components/draft-card";
import { useDrafts } from "@/features/extraction/draft-provider";
import { draftsToSave, validateDrafts } from "@/features/extraction/drafts";
import { useSaveDrafts } from "@/features/extraction/hooks";
import { errorMessage } from "@/lib/errors";
import { useTheme } from "@/theme/use-theme";

export default function ReviewScreen() {
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { state, dispatch } = useDrafts();
  const save = useSaveDrafts();
  const [showErrors, setShowErrors] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Deep link or app restore with no drafts in memory: nothing to review.
  useEffect(() => {
    if (!state.extractionId) router.replace("/");
  }, [state.extractionId]);

  const errors = useMemo(() => validateDrafts(state.drafts), [state.drafts]);
  const includedCount = state.drafts.filter((d) => d.included).length;

  const onSave = async () => {
    setSaveError(null);
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      return;
    }
    if (!state.extractionId) return;
    try {
      const saved = await save.mutateAsync({ extractionId: state.extractionId, drafts: draftsToSave(state.drafts) });
      dispatch({ type: "clear" });
      router.dismissTo({ pathname: "/", params: { added: String(saved.length) } });
    } catch (e) {
      setSaveError(errorMessage(e));
    }
  };

  if (!state.extractionId) return null;

  return (
    <ScreenScrollView
      testID="review-list"
      contentContainerStyle={{ gap: spacing.md, paddingBottom: 140 + insets.bottom }}
      footer={
        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.border,
              padding: spacing.lg,
              paddingBottom: insets.bottom + spacing.md,
            },
          ]}
        >
          <Button
            testID="save-drafts"
            label={
              includedCount === 0
                ? "Select tasks to save"
                : `Save ${includedCount} task${includedCount === 1 ? "" : "s"}`
            }
            icon="checkmark"
            onPress={() => void onSave()}
            loading={save.isPending}
            disabled={includedCount === 0}
            fullWidth
          />
        </View>
      }
    >
      <Text style={[typography.body, { color: colors.textMuted }]}>
        {state.drafts.length === 1 ? "AI found 1 task." : `AI found ${state.drafts.length} tasks.`} Edit anything that’s
        off, untick what you don’t want, then save.
      </Text>

      {state.warnings.length > 0 ? (
        <Banner
          tone="warning"
          title="Please double-check"
          onDismiss={() => dispatch({ type: "dismissWarnings" })}
          testID="review-warnings"
        >
          <View style={{ gap: 2 }}>
            {state.warnings.map((w, i) => (
              // Two warnings can share a text (e.g. two merged duplicates), so key by position.
              <Text key={`${i}-${w}`} style={[typography.caption, { color: colors.text }]}>
                • {w}
              </Text>
            ))}
          </View>
        </Banner>
      ) : null}

      {saveError ? (
        <Banner tone="error" testID="save-error">
          {saveError}
        </Banner>
      ) : null}

      {state.drafts.map((draft, index) => (
        <DraftCard
          key={draft.key}
          index={index}
          draft={draft}
          error={showErrors ? errors[draft.key] : undefined}
          onChange={(patch) => dispatch({ type: "update", key: draft.key, patch })}
          onToggle={() => dispatch({ type: "toggle", key: draft.key })}
          onRemove={() => dispatch({ type: "remove", key: draft.key })}
        />
      ))}

      <Button
        testID="add-draft"
        label="Add another task"
        icon="add"
        variant="ghost"
        onPress={() => dispatch({ type: "add" })}
      />
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopWidth: StyleSheet.hairlineWidth },
});
