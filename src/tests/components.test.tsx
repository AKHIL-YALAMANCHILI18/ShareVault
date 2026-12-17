import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { FilePreviewRenderer } from "@/components/files/FilePreviewRenderer";
import { PublicSharePage } from "@/pages/PublicSharePage";
import { SignInPage } from "@/pages/auth/SignInPage";

describe("SignInPage", () => {
  it("validates empty form submission and toggles password visibility", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SignInPage />
      </MemoryRouter>
    );

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(passwordInput).toHaveAttribute("type", "text");

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(await screen.findByText("Password is required")).toBeInTheDocument();
  });
});

describe("PublicSharePage", () => {
  it("renders invalid link state when token fragment is missing", async () => {
    render(
      <MemoryRouter initialEntries={["/share"]}>
        <PublicSharePage />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Invalid sharing link" })).toBeInTheDocument();
    expect(screen.getByText(/missing a valid access token/i)).toBeInTheDocument();
  });
});

describe("FilePreviewRenderer", () => {
  it("sanitizes malicious HTML/script tags in Markdown previews", async () => {
    const maliciousMd = "# Heading\n\n<script>window.__xss=1</script><img src=x onerror=\"alert(1)\" />Safe text";
    const blob = new Blob([maliciousMd], { type: "text/markdown" });
    // Polyfill blob.text() for jsdom if missing
    if (!blob.text) {
      Object.defineProperty(blob, "text", {
        value: async () => maliciousMd,
      });
    }

    const { container } = render(
      <FilePreviewRenderer
        blob={blob}
        filename="notes.md"
        mimeType="text/markdown"
        sizeBytes={maliciousMd.length}
        onDownload={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Heading")).toBeInTheDocument();
    });
    expect(container.querySelector("script")).toBeNull();
    expect(container.innerHTML).not.toContain("onerror");
  });

  it("shows download fallback for unsupported Office documents", () => {
    const onDownload = vi.fn();
    render(
      <FilePreviewRenderer
        blob={null}
        filename="proposal.docx"
        mimeType="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        sizeBytes={4096}
        onDownload={onDownload}
      />
    );

    expect(screen.getByText("Preview not available")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download file/i })).toBeInTheDocument();
  });
});
