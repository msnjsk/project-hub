import { z } from "zod";

import { MIN_PASSWORD_LENGTH } from "./password";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(1024),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(1024),
    newPassword: z.string().min(MIN_PASSWORD_LENGTH, `must be at least ${MIN_PASSWORD_LENGTH} characters`).max(1024),
  })
  .refine((value) => value.newPassword !== value.currentPassword, { path: ["newPassword"], message: "must differ from the current password" });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
