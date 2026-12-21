import { QueryClient } from "@tanstack/react-query";
import { AppError } from "./errors";

/** Don't retry errors that can't succeed on retry (validation, auth, not found). */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof AppError && !error.retryable) return false;
  return failureCount < 2;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: shouldRetry,
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      },
      mutations: {
        retry: false,
      },
    },
  });
}
