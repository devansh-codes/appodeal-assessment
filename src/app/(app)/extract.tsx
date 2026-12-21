/**
 * Step 1 of AI extraction: paste free-form text and send it for extraction.
 * Handles loading, cancellation, every error code, and the "no tasks found" case.
 */
import { LIMITS } from "@contract";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { ScreenScrollView } from "@/components/ui/screen-scroll-view";
import { EXAMPLE_TEXT } from "@/features/extraction/constants";
import { useProgressMessage } from "@/features/extraction/use-progress-message";
import { useDrafts } from "@/features/extraction/draft-provider";
import { useExtractTasks } from "@/features/extraction/hooks";
import { AppError, toAppError } from "@/lib/errors";
import { useTheme } from "@/theme/use-theme";

export default function ExtractScreen() {
  const { colors, spacing, typography, radius } = useTheme();
  const { dispatch } = useDrafts();
  const extract = useExtractTasks();
  const [text, setText] = useState("");
  const [error, setError] = useState<AppError | null>(null);
  const [noTasks, setNoTasks] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Cancel an in-flight request if the user leaves the screen.
  useEffect(() => () => abortRef.current?.abort(), []);

  const trimmed = text.trim();
  const tooShort = trimmed.length < LIMITS.extractionInputMin;
  const tooLong = trimmed.length > LIMITS.extractionInputMax;
  const loading = extract.isPending;
  const progressMessage = useProgressMessage(loading);

  const run = async () => {
    setError(null);
    setNoTasks(false);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await extract.mutateAsync({ text: trimmed, signal: controller.signal });
      if (response.tasks.length === 0) {
        setNoTasks(true);
        return;
      }
      dispatch({ type: "load", response });
      router.push("/review");
    } catch (e) {
      const appError = toAppError(e);
      if (appError.code !== "CANCELLED") setError(appError);
    } finally {
      abortRef.current = null;
    }
  };

  const cancel = () => abortRef.current?.abort();

  return (
    <ScreenScrollView>
      <Text style={[typography.body, { color: colors.textMuted }]}>
        Paste notes, an email or a brain dump. AI will pull out the tasks, priorities and deadlines, and you can review
        everything before it’s saved.
      </Text>

      <TextField
        testID="extract-input"
        label="Your notes"
        placeholder="e.g. Tomorrow I need to review the report and call Sam by Friday…"
        value={text}
        onChangeText={(v) => {
          setText(v);
          setNoTasks(false);
        }}
        multiline
        editable={!loading}
        style={{ minHeight: 200 }}
        maxLengthCounter={LIMITS.extractionInputMax}
        error={tooLong ? `Please shorten your text to ${LIMITS.extractionInputMax} characters.` : undefined}
      />

      {!text ? (
        <Pressable
          testID="use-example"
          onPress={() => setText(EXAMPLE_TEXT)}
          accessibilityRole="button"
          style={{
            alignSelf: "flex-start",
            backgroundColor: colors.primaryMuted,
            borderRadius: radius.pill,
            paddingHorizontal: 12,
            paddingVertical: 7,
          }}
        >
          <Text style={[typography.caption, { color: colors.primary }]}>Try an example</Text>
        </Pressable>
      ) : null}

      {noTasks ? (
        <Banner tone="info" title="No tasks found" testID="no-tasks">
          We couldn’t find anything actionable in that text. Try describing what needs to be done, e.g. “Call the bank
          tomorrow”.
        </Banner>
      ) : null}

      {error ? (
        <Banner
          tone="error"
          title={errorTitle(error)}
          testID="extract-error"
          actionLabel={error.retryable && error.code !== "RATE_LIMITED" ? "Try again" : undefined}
          onAction={() => void run()}
        >
          {error.message}
        </Banner>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <Button
          testID="extract-submit"
          label={loading ? progressMessage : "Extract tasks"}
          icon="sparkles"
          onPress={() => void run()}
          loading={loading}
          disabled={tooShort || tooLong}
          fullWidth
        />
        {loading ? <Button testID="extract-cancel" label="Cancel" variant="ghost" onPress={cancel} fullWidth /> : null}
      </View>

      <Text style={[typography.small, { color: colors.textSubtle, textAlign: "center" }]}>
        Your text is sent securely to an AI provider for processing and is not stored by this app.
      </Text>
    </ScreenScrollView>
  );
}

function errorTitle(error: AppError): string {
  switch (error.code) {
    case "RATE_LIMITED":
      return "Hourly limit reached";
    case "NETWORK":
      return "You're offline";
    case "UNAUTHORIZED":
      return "Session expired";
    case "INVALID_REQUEST":
      return "Check your text";
    default:
      return "Couldn't extract tasks";
  }
}
