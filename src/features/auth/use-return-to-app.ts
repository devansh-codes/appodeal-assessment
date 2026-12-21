import { useEffect, useRef } from "react";
import { AppState } from "react-native";

/**
 * Calls `onReturn` when the user comes back to the app after leaving it, e.g.
 * switching to their mail app to tap a confirmation link and then switching back.
 *
 * Only a real trip to the background counts: "inactive" alone (Control Center,
 * a system alert, the app switcher peeking) doesn't fire it.
 */
export function useReturnToApp(onReturn: () => void, enabled = true): void {
  const callback = useRef(onReturn);
  useEffect(() => {
    callback.current = onReturn;
  }, [onReturn]);

  useEffect(() => {
    if (!enabled) return;
    let wentToBackground = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") wentToBackground = true;
      if (state === "active" && wentToBackground) {
        wentToBackground = false;
        callback.current();
      }
    });
    return () => subscription.remove();
  }, [enabled]);
}
