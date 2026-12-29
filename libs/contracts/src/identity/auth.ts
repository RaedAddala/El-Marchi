import * as z from 'zod/mini';
import { accountSchema } from './account.js';
import { personNameSchema, emailSchema, givenPasswordSchema, newPasswordSchema } from './fields.js';

export const signUpSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  name: personNameSchema,
});

export type SignUp = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({ email: emailSchema, password: givenPasswordSchema });

export type SignIn = z.infer<typeof signInSchema>;

export const confirmPasswordSchema = z.object({ password: givenPasswordSchema });

export type ConfirmPassword = z.infer<typeof confirmPasswordSchema>;

export const changePasswordSchema = z.object({ newPassword: newPasswordSchema });

export type ChangePassword = z.infer<typeof changePasswordSchema>;

export const signInResultSchema = z.object({
  next: z.enum(['done', 'confirm_email', 'enter_code']),
  account: z.nullable(accountSchema),
});

export type SignInResult = z.infer<typeof signInResultSchema>;

export const requestPasswordResetSchema = z.object({ email: emailSchema });

export type RequestPasswordReset = z.infer<typeof requestPasswordResetSchema>;

const linkTokenSchema = z.string().check(z.minLength(1), z.maxLength(200));

export const resetPasswordSchema = z.object({
  token: linkTokenSchema,
  newPassword: newPasswordSchema,
});

export type ResetPassword = z.infer<typeof resetPasswordSchema>;

export const changeEmailSchema = z.object({ newEmail: emailSchema });

export type ChangeEmail = z.infer<typeof changeEmailSchema>;

export const confirmEmailSchema = z.object({ token: linkTokenSchema });

export type ConfirmEmail = z.infer<typeof confirmEmailSchema>;

export const TWO_FACTOR_CODE_LENGTH = 6;

export const verifyCodeSchema = z.object({
  code: z.string().check(z.regex(new RegExp(`^\\d{${TWO_FACTOR_CODE_LENGTH}}$`))),
});

export type VerifyCode = z.infer<typeof verifyCodeSchema>;
