import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { compareVersions, findUpdate, UpdateBanner } from "./update";

const release = (tag: string, assets = [{ name: "Inkling.apk", browser_download_url: `https://example.test/${tag}/Inkling.apk` }]) =>
  (async () => new Response(JSON.stringify({ tag_name: tag, html_url: `https://example.test/${tag}`, assets }))) as unknown as typeof fetch;

describe("updates", () => {
  it("compares versions numerically", () => {
    expect(compareVersions("v1.10.0", "1.9.2")).toBe(1);
    expect(compareVersions("1.2.0", "v1.2.0")).toBe(0);
    expect(compareVersions("1.2.0", "1.2.1")).toBe(-1);
  });
  it("finds a newer release's APK and ignores same, older or APK-less releases", async () => {
    expect(await findUpdate("1.2.0", release("v1.3.0"))).toEqual({ version: "1.3.0", apk: "https://example.test/v1.3.0/Inkling.apk", page: "https://example.test/v1.3.0" });
    expect(await findUpdate("1.2.0", release("v1.2.0"))).toBeNull();
    expect(await findUpdate("1.2.0", release("v1.1.0"))).toBeNull();
    expect(await findUpdate("1.2.0", release("v1.3.0", []))).toBeNull();
    expect(await findUpdate("1.2.0", (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBeNull();
  });
  it("shows nothing outside the Android app", () => {
    render(<UpdateBanner enabled={false} />);
    expect(screen.queryByTestId("ink-update")).toBeNull();
  });
  it("offers the update, and Not now hides that version", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = release("v99.0.0");
    try {
      localStorage.clear();
      const { unmount } = render(<UpdateBanner enabled />);
      await waitFor(() => expect(screen.getByTestId("ink-update")).toBeTruthy());
      expect(screen.getByText("Update").getAttribute("href")).toBe("https://example.test/v99.0.0/Inkling.apk");
      fireEvent.click(screen.getByText("Not now"));
      expect(screen.queryByTestId("ink-update")).toBeNull();
      unmount();
      render(<UpdateBanner enabled />);
      await new Promise(r => setTimeout(r, 20));
      expect(screen.queryByTestId("ink-update")).toBeNull();
    } finally { globalThis.fetch = real; }
  });
});
