/** Test double for LlmClient: replays scripted responses and records requests. */
import type { LlmClient, LlmRequest, LlmResponse } from "../llm/types.ts";

export type ScriptedStep = Partial<LlmResponse> | Error | ((req: LlmRequest) => Promise<LlmResponse>);

export class FakeLlm implements LlmClient {
  readonly model = "fake-model";
  readonly requests: LlmRequest[] = [];
  private readonly steps: ScriptedStep[];

  constructor(...steps: ScriptedStep[]) {
    this.steps = steps;
  }

  async generate(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const step = this.steps.shift();
    if (step === undefined) throw new Error("FakeLlm: no scripted response left");
    if (step instanceof Error) throw step;
    if (typeof step === "function") return step(request);
    return {
      text: "",
      stopReason: "end_turn",
      model: this.model,
      usage: { inputTokens: 100, outputTokens: 50 },
      ...step,
    };
  }
}

export const tasksJson = (tasks: unknown[]) => JSON.stringify({ tasks });
