import { z } from "zod";

export const PASSWORD_MIN = 8;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required.")
  .pipe(z.email("Enter a valid email address."));

export const SignInSchema = z.object({
  email,
  password: z.string().min(1, "Password is required."),
});

const newPassword = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(72, "Use at most 72 characters.");

const passwordsMatch = {
  check: (v: { password: string; confirmPassword: string }) => v.password === v.confirmPassword,
  params: { message: "Passwords don't match.", path: ["confirmPassword"] },
};

export const SignUpSchema = z
  .object({ email, password: newPassword, confirmPassword: z.string() })
  .refine(passwordsMatch.check, passwordsMatch.params);

export const ForgotPasswordSchema = z.object({ email });

export const NewPasswordSchema = z
  .object({ password: newPassword, confirmPassword: z.string() })
  .refine(passwordsMatch.check, passwordsMatch.params);

export type SignInValues = z.infer<typeof SignInSchema>;
export type SignUpValues = z.infer<typeof SignUpSchema>;
export type ForgotPasswordValues = z.infer<typeof ForgotPasswordSchema>;
export type NewPasswordValues = z.infer<typeof NewPasswordSchema>;
