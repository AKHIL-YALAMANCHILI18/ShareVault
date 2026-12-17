import { describe, expect, it } from "vitest";
import { signInSchema, signUpSchema } from "@/schemas/auth";
import { folderNameSchema, renameFileSchema, shareRecipientSchema } from "@/schemas/files";

describe("Authentication schemas", () => {
  it("validates sign-in credentials", () => {
    expect(signInSchema.safeParse({ email: "alex@sharevault.app", password: "secret" }).success).toBe(true);
    expect(signInSchema.safeParse({ email: "not-an-email", password: "secret" }).success).toBe(false);
    expect(signInSchema.safeParse({ email: "alex@sharevault.app", password: "" }).success).toBe(false);
  });

  it("enforces matching passwords on sign-up", () => {
    const mismatch = signUpSchema.safeParse({
      displayName: "Alex",
      email: "alex@sharevault.app",
      password: "Password123",
      confirmPassword: "Password456",
    });
    expect(mismatch.success).toBe(false);

    const valid = signUpSchema.safeParse({
      displayName: "Alex",
      email: "alex@sharevault.app",
      password: "Password123",
      confirmPassword: "Password123",
    });
    expect(valid.success).toBe(true);
  });
});

describe("File and sharing schemas", () => {
  it("rejects path traversal in folder and file names", () => {
    expect(folderNameSchema.safeParse({ name: "../secrets" }).success).toBe(false);
    expect(folderNameSchema.safeParse({ name: "a/b" }).success).toBe(false);
    expect(folderNameSchema.safeParse({ name: "Q4 Reports" }).success).toBe(true);

    expect(renameFileSchema.safeParse({ name: "..\\evil.txt" }).success).toBe(false);
    expect(renameFileSchema.safeParse({ name: "Launch-Brief.md" }).success).toBe(true);
  });

  it("validates recipient sharing roles", () => {
    expect(shareRecipientSchema.safeParse({ email: "maya@demo.com", role: "viewer" }).success).toBe(true);
    expect(shareRecipientSchema.safeParse({ email: "liam@demo.com", role: "editor" }).success).toBe(true);
    expect(shareRecipientSchema.safeParse({ email: "liam@demo.com", role: "owner" }).success).toBe(false);
  });
});
