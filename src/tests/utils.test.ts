import { describe, expect, it } from "vitest";
import { getFileCategory, isMarkdownFile, isPreviewSupported } from "@/lib/constants";
import { formatBytes, getInitials } from "@/lib/utils";

describe("Utility helpers", () => {
  it("formats byte sizes accurately", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10 MB");
  });

  it("computes initials cleanly", () => {
    expect(getInitials("Alex Rivera")).toBe("AR");
    expect(getInitials("maya@demo.com")).toBe("MA");
  });

  it("categorizes files and preview support safely", () => {
    expect(getFileCategory("image/png", "photo.png")).toBe("image");
    expect(getFileCategory("application/pdf", "doc.pdf")).toBe("pdf");
    expect(getFileCategory("text/markdown", "notes.md")).toBe("text");
    expect(isMarkdownFile("text/markdown", "notes.md")).toBe(true);
    expect(isPreviewSupported("image/png", "photo.png")).toBe(true);
    expect(isPreviewSupported("image/svg+xml", "icon.svg")).toBe(false);
    expect(
      isPreviewSupported(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "report.docx"
      )
    ).toBe(false);
  });
});
