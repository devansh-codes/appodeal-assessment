import * as Haptics from "expo-haptics";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionSheetIOS, Alert, Platform, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ErrorView, LoadingView, MessageView } from "@/components/ui/state-views";
import { Toast } from "@/components/ui/toast";
import { useAuth } from "@/features/auth/auth-provider";
import { TaskRow } from "@/features/tasks/components/task-row";
import { formatLongDate, todayIso } from "@/features/tasks/dates";
import { useTasks, useUpdateTask } from "@/features/tasks/hooks";
import { countTasks, groupTasks, type TaskFilter } from "@/features/tasks/selectors";
import type { TaskStatus } from "@contract";
import type { Task } from "@/features/tasks/types";
import { errorMessage } from "@/lib/errors";
import { useTheme } from "@/theme/use-theme";

export default function TaskListScreen() {
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { session, signOut } = useAuth();
  const { added } = useLocalSearchParams<{ added?: string }>();
  const tasksQuery = useTasks();
  const updateTask = useUpdateTask();
  const [filter, setFilter] = useState<TaskFilter>("active");
  const [refreshing, setRefreshing] = useState(false);
  const [undo, setUndo] = useState<{ task: Task; previous: TaskStatus } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const today = todayIso();

  useEffect(() => () => clearTimeout(undoTimer.current ?? undefined), []);

  // Confirmation after saving AI drafts: the review screen passes ?added=N.
  // The notice is derived from the param and cleared after a few seconds.
  const addedCount = added ? Number(added) : 0;
  const notice = addedCount > 0 ? `${addedCount} task${addedCount === 1 ? "" : "s"} added.` : null;
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => router.setParams({ added: undefined }), 4000);
    return () => clearTimeout(timer);
  }, [added]);

  const tasks = tasksQuery.data;
  const sections = useMemo(() => (tasks ? groupTasks(tasks, filter, today) : []), [tasks, filter, today]);
  const counts = useMemo(() => countTasks(tasks ?? [], today), [tasks, today]);

  const onToggle = useCallback(
    (task: Task) => {
      const completing = task.status !== "done";
      const nextStatus = completing ? "done" : "todo";
      if (Platform.OS !== "web") {
        if (completing) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        else Haptics.selectionAsync().catch(() => {});
      }
      updateTask.mutate(
        { id: task.id, patch: { status: nextStatus } },
        { onError: (error) => Alert.alert("Couldn't update the task", errorMessage(error)) },
      );
      // Completing hides the task from "Active", so offer a few seconds to take it back.
      clearTimeout(undoTimer.current ?? undefined);
      if (completing) {
        setUndo({ task, previous: task.status });
        undoTimer.current = setTimeout(() => setUndo(null), 5000);
      } else {
        setUndo(null);
      }
    },
    [updateTask],
  );

  const onUndo = () => {
    if (!undo) return;
    clearTimeout(undoTimer.current ?? undefined);
    updateTask.mutate({ id: undo.task.id, patch: { status: undo.previous } });
    setUndo(null);
  };

  const onOpen = useCallback((task: Task) => router.push(`/tasks/${task.id}`), []);

  const onRefresh = async () => {
    setRefreshing(true);
    await tasksQuery.refetch();
    setRefreshing(false);
  };

  const openAccount = () => {
    const email = session?.user.email ?? "your account";
    const doSignOut = () => signOut().catch((e) => Alert.alert("Couldn't sign out", errorMessage(e)));
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: "Signed in as",
          message: email,
          options: ["Sign out", "Cancel"],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (index) => index === 0 && doSignOut(),
      );
    } else if (Platform.OS === "web") {
      if (globalThis.confirm?.(`Signed in as ${email}. Sign out?`)) doSignOut();
    } else {
      Alert.alert("Signed in as", email, [
        { text: "Cancel", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: doSignOut },
      ]);
    }
  };

  const header = (
    <Stack.Screen
      options={{
        headerLeft: () => (
          <IconButton icon="person-circle-outline" size={26} label="Account" onPress={openAccount} testID="account" />
        ),
        headerRight: () => (
          <IconButton
            icon="add-circle"
            size={28}
            label="New task"
            onPress={() => router.push("/tasks/new")}
            testID="new-task"
          />
        ),
      }}
    />
  );

  if (tasksQuery.isPending) {
    return (
      <>
        {header}
        <LoadingView label="Loading your tasks…" />
      </>
    );
  }

  if (tasksQuery.isError && !tasks) {
    return (
      <>
        {header}
        <ErrorView message={errorMessage(tasksQuery.error)} onRetry={() => tasksQuery.refetch()} />
      </>
    );
  }

  const summary = [
    counts.dueToday > 0 ? `${counts.dueToday} due today` : null,
    counts.overdue > 0 ? `${counts.overdue} overdue` : null,
  ].filter(Boolean);
  const summaryText =
    counts.active === 0
      ? counts.all === 0
        ? "Let’s get your first task in."
        : "Everything’s done. Nice work."
      : summary.length > 0
        ? summary.join(" · ")
        : `${counts.active} open task${counts.active === 1 ? "" : "s"}, nothing due today.`;

  const emptyCopy: Record<TaskFilter, { title: string; message: string }> = {
    active:
      counts.all === 0
        ? { title: "No tasks yet", message: "Add one yourself, or paste some notes and let AI pull the tasks out." }
        : { title: "All caught up", message: "Nothing left to do. Enjoy it." },
    completed: { title: "Nothing completed yet", message: "Tasks you finish will show up here." },
    all: { title: "No tasks yet", message: "Add your first task to get started." },
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {header}
      <SectionList
        testID="task-list"
        sections={sections}
        keyExtractor={(t) => t.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: spacing.lg,
          paddingBottom: 120 + insets.bottom,
          gap: spacing.sm,
          flexGrow: 1,
        }}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
            <View style={{ gap: 2 }} testID="list-summary">
              <Text style={[typography.caption, styles.overline, { color: colors.textSubtle }]}>
                {formatLongDate(today).toUpperCase()}
              </Text>
              <Text style={[typography.bodyStrong, { color: counts.overdue > 0 ? colors.danger : colors.text }]}>
                {summaryText}
              </Text>
            </View>
            {tasksQuery.isError ? (
              <Banner tone="warning" actionLabel="Retry" onAction={() => tasksQuery.refetch()}>
                {`Showing saved data. ${errorMessage(tasksQuery.error)}`}
              </Banner>
            ) : null}
            <SegmentedControl
              testID="task-filter"
              accessibilityLabel="Filter tasks"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "active", label: `Active ${counts.active}` },
                { value: "completed", label: `Done ${counts.completed}` },
                { value: "all", label: `All ${counts.all}` },
              ]}
            />
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text
            accessibilityRole="header"
            style={[
              typography.caption,
              styles.sectionHeader,
              { color: section.key === "overdue" ? colors.danger : colors.textMuted, marginTop: spacing.md },
            ]}
          >
            {section.title.toUpperCase()} · {section.data.length}
          </Text>
        )}
        renderItem={({ item }) => <TaskRow task={item} today={today} onToggle={onToggle} onPress={onOpen} />}
        ListEmptyComponent={<MessageView testID="empty-state" icon="checkbox-outline" {...emptyCopy[filter]} />}
      />
      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
            paddingTop: spacing.md,
            paddingBottom: insets.bottom + spacing.md,
            paddingHorizontal: spacing.lg,
            gap: spacing.md,
          },
        ]}
      >
        {undo ? (
          <Toast testID="undo-toast" message={`Completed “${undo.task.title}”`} actionLabel="Undo" onAction={onUndo} />
        ) : notice ? (
          <Toast testID="added-notice" icon="sparkles" message={notice} />
        ) : null}
        <Button
          testID="open-extract"
          label="Add tasks with AI"
          icon="sparkles"
          onPress={() => router.push("/extract")}
          fullWidth
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { letterSpacing: 0.6 },
  overline: { letterSpacing: 0.8 },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopWidth: StyleSheet.hairlineWidth },
});
