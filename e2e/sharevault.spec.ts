import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "laptop", width: 1024, height: 768 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
];

test.describe("ShareVault Authentication & Public Share", () => {
  test("redirects unauthenticated user to sign-in page", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/auth\/sign-in/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("validates sign-in form and toggles password visibility", async ({ page }) => {
    await page.goto("/auth/sign-in");
    const passwordInput = page.getByLabel("Password", { exact: true });
    await expect(passwordInput).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(passwordInput).toHaveAttribute("type", "text");

    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Enter a valid email address")).toBeVisible();
  });

  test("navigates between sign-in, sign-up, and forgot-password", async ({ page }) => {
    await page.goto("/auth/sign-in");
    await page.getByRole("link", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/auth\/sign-up/);
    await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();

    await page.getByRole("link", { name: "Sign in" }).click();
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/auth\/forgot-password/);
    await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  });

  test("renders invalid link state on /share without token", async ({ page }) => {
    await page.goto("/share");
    await expect(page.getByRole("heading", { name: "Invalid sharing link" })).toBeVisible();
  });

  for (const vp of VIEWPORTS) {
    test(`has no horizontal overflow at ${vp.name} (${vp.width}px)`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/auth/sign-in");
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(overflow).toBe(false);
    });
  }
});
