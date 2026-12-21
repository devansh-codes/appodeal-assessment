import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { DraftProvider } from "@/features/extraction/draft-provider";
import type { DraftState } from "@/features/extraction/drafts";

/** Renders with a fresh QueryClient (no retries) and a DraftProvider. */
export function renderWithProviders(ui: ReactElement, options: { drafts?: DraftState } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <DraftProvider initialState={options.drafts}>{ui}</DraftProvider>
    </QueryClientProvider>,
  );
}
