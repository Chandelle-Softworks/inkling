// The adapter keeps the Compendium's Btn contract the core relies on: icon-only = aria-label, pressed = aria-pressed.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Btn } from "./ui";

describe("ui adapter", () => {
  it("icon-only buttons are named by label, toggles by aria-pressed", () => {
    render(<><Btn icon="copy" label="Copy it" /><Btn pressed>On</Btn></>);
    expect(screen.getByLabelText("Copy it")).toBeTruthy();
    expect(screen.getByText("On").closest("button")!.getAttribute("aria-pressed")).toBe("true");
  });
});
