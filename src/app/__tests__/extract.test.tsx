import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { requestExtraction } from "@/features/extraction/api";
import { EXAMPLE_TEXT } from "@/features/extraction/constants";
import { AppError } from "@/lib/errors";
import { renderWithProviders } from "@/test/render";
import ExtractScreen from "../(app)/extract";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/features/extraction/api", () => ({ requestExtraction: jest.fn() }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() } }));

const mockRequest = requestExtraction as jest.MockedFunction<typeof requestExtraction>;

const response = {
  extraction_id: "0a6b9a8e-36f6-4a5d-8a7d-5d2f6a1d9c00",
  reference_date: "2026-12-16",
  warnings: [],
  tasks: [
    {
      title: "Fix bug",
      description: null,
      priority: "high" as const,
      due_date: null,
      due_phrase: null,
      source_quote: null,
    },
  ],
};

beforeEach(() => jest.clearAllMocks());

describe("ExtractScreen", () => {
  it("keeps the extract button disabled until there is enough text", async () => {
    await renderWithProviders(<ExtractScreen />);
    expect(screen.getByTestId("extract-submit")).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId("extract-input"), "ab");
    expect(screen.getByTestId("extract-submit")).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId("extract-input"), "Call mom");
    expect(screen.getByTestId("extract-submit")).toBeEnabled();
  });

  it("fills in the example from the brief", async () => {
    await renderWithProviders(<ExtractScreen />);
    await fireEvent.press(screen.getByTestId("use-example"));
    expect(screen.getByTestId("extract-input").props.value).toBe(EXAMPLE_TEXT);
  });

  it("sends the trimmed text and navigates to review on success", async () => {
    mockRequest.mockResolvedValue(response);
    await renderWithProviders(<ExtractScreen />);
    await fireEvent.changeText(screen.getByTestId("extract-input"), "  Fix the bug tomorrow  ");
    await fireEvent.press(screen.getByTestId("extract-submit"));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/review"));
    expect(mockRequest).toHaveBeenCalledWith(
      "Fix the bug tomorrow",
      expect.objectContaining({ signal: expect.any(Object) }),
    );
  });

  it("explains when no tasks were found instead of navigating", async () => {
    mockRequest.mockResolvedValue({ ...response, tasks: [] });
    await renderWithProviders(<ExtractScreen />);
    await fireEvent.changeText(screen.getByTestId("extract-input"), "What a lovely day");
    await fireEvent.press(screen.getByTestId("extract-submit"));
    expect(await screen.findByTestId("no-tasks")).toBeOnTheScreen();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("offers a retry for retryable errors and retries on tap", async () => {
    mockRequest
      .mockRejectedValueOnce(new AppError("AI_TIMEOUT", "The AI took too long to respond.", { retryable: true }))
      .mockResolvedValueOnce(response);
    await renderWithProviders(<ExtractScreen />);
    await fireEvent.changeText(screen.getByTestId("extract-input"), "Fix the bug");
    await fireEvent.press(screen.getByTestId("extract-submit"));

    expect(await screen.findByText("The AI took too long to respond.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/review"));
  });

  it("shows the rate-limit message without a retry button", async () => {
    mockRequest.mockRejectedValue(
      new AppError("RATE_LIMITED", "Try again in 12 minutes.", { retryable: true, retryAfterSeconds: 720 }),
    );
    await renderWithProviders(<ExtractScreen />);
    await fireEvent.changeText(screen.getByTestId("extract-input"), "Fix the bug");
    await fireEvent.press(screen.getByTestId("extract-submit"));

    expect(await screen.findByText("Hourly limit reached")).toBeOnTheScreen();
    expect(screen.getByText("Try again in 12 minutes.")).toBeOnTheScreen();
    expect(screen.queryByText("Try again")).toBeNull();
  });

  it("silently resets when the user cancels", async () => {
    mockRequest.mockImplementation(
      (_text, { signal } = {}) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new AppError("CANCELLED", "Cancelled.")));
        }),
    );
    await renderWithProviders(<ExtractScreen />);
    await fireEvent.changeText(screen.getByTestId("extract-input"), "Fix the bug");
    await fireEvent.press(screen.getByTestId("extract-submit"));
    await fireEvent.press(await screen.findByTestId("extract-cancel"));

    await waitFor(() => expect(screen.queryByTestId("extract-cancel")).toBeNull());
    expect(screen.queryByTestId("extract-error")).toBeNull();
  });
});
