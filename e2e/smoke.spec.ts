import { expect, test } from "@playwright/test";

test("홈 화면이 열리고 선생님 로그인 링크가 보인다", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("한국어 수업");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "한국어 수업"
  );
  await expect(page.getByRole("link", { name: "선생님 로그인" }).first()).toBeVisible();
});

test("로그인하지 않으면 /admin은 로그인 화면으로 보낸다", async ({ page }) => {
  await page.goto("/admin");

  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fadmin/);
});

test("로그인하지 않으면 /class는 홈으로 보낸다", async ({ page }) => {
  await page.goto("/class");

  await expect(page).toHaveURL("/");
});
