import { SignInSchema, SignUpSchema } from "./validation";

describe("SignInSchema", () => {
  it("normalises email case and whitespace", () => {
    expect(SignInSchema.parse({ email: "  Dev@Example.COM ", password: "x" }).email).toBe("dev@example.com");
  });
  it.each([
    [{ email: "", password: "x" }, "Email is required."],
    [{ email: "not-an-email", password: "x" }, "Enter a valid email address."],
    [{ email: "a@b.co", password: "" }, "Password is required."],
  ])("rejects %o", (values, message) => {
    expect(SignInSchema.safeParse(values).error?.issues[0].message).toBe(message);
  });
});

describe("SignUpSchema", () => {
  const ok = { email: "a@b.co", password: "longenough", confirmPassword: "longenough" };
  it("accepts matching passwords of 8+ characters", () => {
    expect(SignUpSchema.safeParse(ok).success).toBe(true);
  });
  it("rejects short passwords", () => {
    const r = SignUpSchema.safeParse({ ...ok, password: "short", confirmPassword: "short" });
    expect(r.error?.issues[0].message).toMatch(/at least 8/);
  });
  it("rejects mismatched confirmation on the confirm field", () => {
    const r = SignUpSchema.safeParse({ ...ok, confirmPassword: "different" });
    expect(r.error?.issues[0]).toMatchObject({ path: ["confirmPassword"], message: "Passwords don't match." });
  });
});
