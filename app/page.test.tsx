import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import Home from "@/app/page";

test("홈 화면은 학생 안내와 선생님 로그인 링크를 보여준다", () => {
  render(<Home />);

  expect(
    screen.getByRole("heading", { level: 1, name: "한국어 수업" })
  ).toBeInTheDocument();
  expect(screen.getByText(/QR 코드를 휴대폰으로/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "선생님 로그인" })).toHaveAttribute(
    "href",
    "/auth/login"
  );
});
