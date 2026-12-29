import { z } from "zod";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));
const existingPassword = z.string().min(1, "Enter your password");
const newPassword = z
  .string()
  .min(8, "Use at least 8 characters for the password")
  // bcrypt ignores everything after 72 bytes.
  .refine((value) => Buffer.byteLength(value) <= 72, "That password is too long");
const token = z.string("This link is not complete").min(1, "This link is not complete").max(1000);

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email,
  password: newPassword,
});
export const loginSchema = z.object({ email, password: existingPassword });
export const emailSchema = z.object({ email });
export const tokenSchema = z.object({ token });
export const resetPasswordSchema = z.object({ token, password: newPassword });
export const changePasswordSchema = z.object({
  currentPassword: existingPassword,
  password: newPassword,
});
export const deleteAccountSchema = z.object({ currentPassword: existingPassword });
