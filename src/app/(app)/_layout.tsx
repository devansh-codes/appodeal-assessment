import { Stack } from "expo-router";
import { DraftProvider } from "@/features/extraction/draft-provider";

export default function AppLayout() {
  return (
    <DraftProvider>
      <Stack screenOptions={{ headerBackButtonDisplayMode: "minimal", headerShadowVisible: false }}>
        <Stack.Screen name="index" options={{ title: "Tasks", headerLargeTitle: true }} />
        <Stack.Screen name="tasks/new" options={{ title: "New task", presentation: "modal" }} />
        <Stack.Screen name="tasks/[id]" options={{ title: "Edit task" }} />
        <Stack.Screen name="extract" options={{ title: "Add tasks with AI" }} />
        <Stack.Screen name="review" options={{ title: "Review tasks" }} />
      </Stack>
    </DraftProvider>
  );
}
