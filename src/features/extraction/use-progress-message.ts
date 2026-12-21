import { useEffect, useState } from "react";

export const PROGRESS_MESSAGES = [
  "Reading your notes…",
  "Finding tasks and deadlines…",
  "Working out priorities…",
  "Almost there…",
] as const;

/** Steps through PROGRESS_MESSAGES while loading, so a several-second wait never looks frozen. */
export function useProgressMessage(loading: boolean, intervalMs = 2200): string {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, PROGRESS_MESSAGES.length - 1)), intervalMs);
    return () => {
      clearInterval(timer);
      setStep(0);
    };
  }, [loading, intervalMs]);
  return PROGRESS_MESSAGES[step];
}
