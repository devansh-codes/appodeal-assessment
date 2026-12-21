import { createContext, type Dispatch, type PropsWithChildren, useContext, useReducer } from "react";
import { type DraftAction, draftReducer, type DraftState, initialDraftState } from "./drafts";

const DraftContext = createContext<{ state: DraftState; dispatch: Dispatch<DraftAction> } | null>(null);

/** Holds the extraction drafts while the user moves from the input screen to the review screen. */
export function DraftProvider({
  children,
  initialState = initialDraftState,
}: PropsWithChildren<{ initialState?: DraftState }>) {
  const [state, dispatch] = useReducer(draftReducer, initialState);
  return <DraftContext.Provider value={{ state, dispatch }}>{children}</DraftContext.Provider>;
}

export function useDrafts() {
  const ctx = useContext(DraftContext);
  if (!ctx) throw new Error("useDrafts must be used inside <DraftProvider>");
  return ctx;
}
