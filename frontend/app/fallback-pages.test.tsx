// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import ErrorPage from "./error";
import NotFound from "./not-found";

it("offers a way out of a dead link", () => {
  render(<NotFound />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("This page does not exist");
  expect(screen.getByRole("link", { name: "Go to the home page" })).toBeInTheDocument();
});

it("lets the visitor retry after a crash", () => {
  const reset = vi.fn();
  render(<ErrorPage error={new Error("boom")} reset={reset} />);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(reset).toHaveBeenCalledOnce();
  expect(document.body).not.toHaveTextContent("boom");
});
