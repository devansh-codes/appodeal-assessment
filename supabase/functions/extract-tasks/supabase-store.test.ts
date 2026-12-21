import { createExtractionStore, createSupabaseAuthenticator } from "./supabase-store.ts";

type RpcResult = { data: unknown; error: { code: string; message: string; hint?: string | null } | null };

function fakeClient(options: {
  claims?: Record<string, unknown> | null;
  claimsError?: boolean;
  rpc?: (fn: string, args: Record<string, unknown>) => RpcResult;
}) {
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const client = {
    auth: {
      getClaims: async () =>
        options.claimsError
          ? { data: null, error: new Error("invalid JWT") }
          : { data: options.claims ? { claims: options.claims } : null, error: null },
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return options.rpc?.(fn, args) ?? { data: null, error: null };
    },
  };
  // The real SupabaseClient type is far larger than what we use.
  return { client: client as never, rpcCalls };
}

describe("createSupabaseAuthenticator", () => {
  const userClaims = { sub: "user-123", role: "authenticated" };

  it("resolves the user from a valid bearer token, with a client carrying that token", async () => {
    const { client } = fakeClient({ claims: userClaims });
    const seen: string[] = [];
    const authenticate = createSupabaseAuthenticator((auth) => {
      seen.push(auth);
      return client;
    });
    const user = await authenticate("Bearer abc.def.ghi");
    expect(user?.userId).toBe("user-123");
    expect(seen).toEqual(["Bearer abc.def.ghi"]);
  });

  it.each([
    ["no header", null],
    ["empty header", ""],
    ["non-bearer scheme", "Basic dXNlcjpwYXNz"],
    ["bearer with no token", "Bearer "],
  ])("rejects %s without calling Supabase", async (_label, header) => {
    let called = false;
    const authenticate = createSupabaseAuthenticator(() => {
      called = true;
      return fakeClient({ claims: userClaims }).client;
    });
    expect(await authenticate(header)).toBeNull();
    expect(called).toBe(false);
  });

  it("rejects tokens Supabase can't verify", async () => {
    const authenticate = createSupabaseAuthenticator(() => fakeClient({ claimsError: true }).client);
    expect(await authenticate("Bearer forged")).toBeNull();
  });

  it("rejects the anon key (a valid JWT that isn't a user)", async () => {
    const authenticate = createSupabaseAuthenticator(() => fakeClient({ claims: { role: "anon" } }).client);
    expect(await authenticate("Bearer anon-key")).toBeNull();
  });

  it("rejects tokens without a subject", async () => {
    const authenticate = createSupabaseAuthenticator(() => fakeClient({ claims: { role: "authenticated" } }).client);
    expect(await authenticate("Bearer x")).toBeNull();
  });
});

describe("createExtractionStore", () => {
  const ID = "0a6b9a8e-36f6-4a5d-8a7d-5d2f6a1d9c00";

  it("reserves quota via start_ai_extraction", async () => {
    const { client, rpcCalls } = fakeClient({ rpc: () => ({ data: ID, error: null }) });
    const result = await createExtractionStore(client).reserve(321);
    expect(result).toEqual({ ok: true, extractionId: ID });
    expect(rpcCalls[0]).toEqual({ fn: "start_ai_extraction", args: { p_input_chars: 321 } });
  });

  it("translates PT429 into a rate-limit result using the hint", async () => {
    const { client } = fakeClient({
      rpc: () => ({ data: null, error: { code: "PT429", message: "rate limit", hint: "754" } }),
    });
    expect(await createExtractionStore(client).reserve(10)).toEqual({ ok: false, retryAfterSeconds: 754 });
  });

  it("falls back to one hour when the hint is missing", async () => {
    const { client } = fakeClient({
      rpc: () => ({ data: null, error: { code: "PT429", message: "rate limit", hint: null } }),
    });
    expect(await createExtractionStore(client).reserve(10)).toEqual({ ok: false, retryAfterSeconds: 3600 });
  });

  it("throws on other database errors", async () => {
    const { client } = fakeClient({ rpc: () => ({ data: null, error: { code: "42501", message: "denied" } }) });
    await expect(createExtractionStore(client).reserve(10)).rejects.toThrow(/42501/);
  });

  it("records outcomes via finish_ai_extraction with nulls for missing fields", async () => {
    const { client, rpcCalls } = fakeClient({});
    await createExtractionStore(client).complete(ID, { succeeded: false, latencyMs: 1500, errorCode: "AI_TIMEOUT" });
    expect(rpcCalls[0]).toEqual({
      fn: "finish_ai_extraction",
      args: {
        p_extraction_id: ID,
        p_succeeded: false,
        p_model: null,
        p_task_count: null,
        p_latency_ms: 1500,
        p_input_tokens: null,
        p_output_tokens: null,
        p_error_code: "AI_TIMEOUT",
      },
    });
  });
});
