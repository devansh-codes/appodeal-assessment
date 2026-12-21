/**
 * Orchestrates one extraction: build prompt -> call model -> validate,
 * with a single repair attempt when the output is unusable.
 */
import type { ApiErrorCode, ExtractedTask } from "../contract.ts";
import { type LlmClient, LlmError, type LlmUsage } from "../llm/types.ts";
import { todayInTimeZone } from "./dates.ts";
import { InvalidModelOutputError, normalizeModelOutput } from "./normalize.ts";
import { buildRepairMessage, buildUserMessage, OUTPUT_JSON_SCHEMA, SYSTEM_PROMPT } from "./prompt.ts";

export interface ExtractionInput {
  text: string;
  timezone: string;
  now: Date;
  signal?: AbortSignal;
}

export interface ExtractionResult {
  tasks: ExtractedTask[];
  warnings: string[];
  referenceDate: string;
  model: string;
  usage: LlmUsage;
  attempts: number;
}

/** A failure that maps directly onto a public API error code. */
export type ExtractionErrorCode = Extract<
  ApiErrorCode,
  "AI_TIMEOUT" | "AI_UNAVAILABLE" | "AI_INVALID_RESPONSE" | "AI_REFUSED"
>;

export class ExtractionError extends Error {
  readonly code: ExtractionErrorCode;
  readonly usage: LlmUsage;

  constructor(
    code: ExtractionErrorCode,
    message: string,
    usage: LlmUsage = { inputTokens: 0, outputTokens: 0 },
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "ExtractionError";
    this.code = code;
    this.usage = usage;
  }
}

const MAX_ATTEMPTS = 2;

export async function extractTasks(input: ExtractionInput, llm: LlmClient): Promise<ExtractionResult> {
  const referenceDate = todayInTimeZone(input.now, input.timezone);
  const baseMessage = buildUserMessage({ text: input.text, today: referenceDate, timezone: input.timezone });

  const usage: LlmUsage = { inputTokens: 0, outputTokens: 0 };
  let userMessage = baseMessage;
  let lastProblem = "unknown problem";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let response;
    try {
      response = await llm.generate({
        system: SYSTEM_PROMPT,
        user: userMessage,
        jsonSchema: OUTPUT_JSON_SCHEMA as unknown as Record<string, unknown>,
        signal: input.signal,
      });
    } catch (error) {
      throw mapLlmError(error, usage);
    }

    usage.inputTokens += response.usage.inputTokens;
    usage.outputTokens += response.usage.outputTokens;

    if (response.stopReason === "refusal") {
      throw new ExtractionError("AI_REFUSED", "The AI declined to process this text.", usage);
    }

    try {
      if (response.stopReason === "max_tokens") {
        throw new InvalidModelOutputError("the response was cut off before it finished");
      }
      const { tasks, warnings } = normalizeModelOutput(response.text, { today: referenceDate });
      return { tasks, warnings, referenceDate, model: response.model, usage, attempts: attempt };
    } catch (error) {
      if (!(error instanceof InvalidModelOutputError)) throw error;
      lastProblem = error.message;
      // Repair in a fresh single-turn request: the original prompt, the bad
      // output and what was wrong with it. This keeps the conversation shape
      // simple (no replayed assistant turns).
      userMessage = `${baseMessage}

A previous attempt returned this output:
<previous_output>
${response.text.slice(0, 4000)}
</previous_output>
${buildRepairMessage(lastProblem)}`;
    }
  }

  throw new ExtractionError("AI_INVALID_RESPONSE", `The AI returned an unusable response (${lastProblem}).`, usage);
}

function mapLlmError(error: unknown, usage: LlmUsage): ExtractionError {
  if (error instanceof LlmError) {
    switch (error.kind) {
      case "timeout":
        return new ExtractionError("AI_TIMEOUT", error.message, usage, { cause: error });
      case "unavailable":
      case "config":
        // Config problems are an operator issue; the user just sees "unavailable".
        return new ExtractionError("AI_UNAVAILABLE", error.message, usage, { cause: error });
    }
  }
  return new ExtractionError("AI_UNAVAILABLE", "Unexpected AI provider failure.", usage, { cause: error });
}
