import { z } from "zod";

export const folderNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Folder name is required")
    .max(255, "Folder name is too long")
    .refine((val) => !/[\\/]/.test(val) && !val.includes(".."), {
      message: "Folder name cannot contain slashes or '..'",
    }),
});

export const renameFileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "File name is required")
    .max(255, "File name is too long")
    .refine((val) => !/[\\/]/.test(val) && !val.includes(".."), {
      message: "File name cannot contain slashes or '..'",
    }),
});

export const shareRecipientSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  role: z.enum(["viewer", "editor"]),
});

export const profileSettingsSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(60, "Display name must be 60 characters or fewer"),
  avatar_url: z
    .string()
    .trim()
    .url("Enter a valid URL")
    .or(z.literal(""))
    .optional(),
  default_view: z.enum(["list", "grid"]),
  notify_on_share: z.boolean(),
  notify_on_permission_change: z.boolean(),
});

export type FolderNameInput = z.infer<typeof folderNameSchema>;
export type RenameFileInput = z.infer<typeof renameFileSchema>;
export type ShareRecipientInput = z.infer<typeof shareRecipientSchema>;
export type ProfileSettingsInput = z.infer<typeof profileSettingsSchema>;
