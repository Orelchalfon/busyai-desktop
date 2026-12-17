import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { I18nProvider, messages, type Lang } from "./lib/i18n";
import type { Backend } from "./lib/ipc";
import { mockBackend } from "./lib/mock";

function renderApp(backend: Backend, lang: Lang = "he") {
  return render(
    <I18nProvider lang={lang}>
      <App backend={backend} />
    </I18nProvider>,
  );
}

describe("App", () => {
  it("is right-to-left in Hebrew and left-to-right in English", async () => {
    const user = userEvent.setup();
    renderApp(mockBackend(5));
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByRole("heading", { name: "BusyAI" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: messages.he.switchLangLabel }));
    expect(document.documentElement.dir).toBe("ltr");
    expect(screen.getByLabelText(messages.en.requestLabel)).toBeTruthy();
  });

  it("says what is wrong before sending anything", async () => {
    const user = userEvent.setup();
    const backend = mockBackend(5);
    const startTask = vi.spyOn(backend, "startTask");
    renderApp(backend, "en");
    await user.type(screen.getByLabelText(messages.en.requestLabel), "type hello");
    await user.click(screen.getByLabelText(messages.en["mode.background"]));
    await user.click(screen.getByRole("button", { name: messages.en.start }));
    expect((await screen.findByRole("alert")).textContent).toBe(messages.en["error.background_needs_app"]);
    expect(startTask).not.toHaveBeenCalled();
  });

  it("runs a task, asks before the risky step and sends the user's answer", async () => {
    const user = userEvent.setup();
    const backend = mockBackend(5);
    const answer = vi.spyOn(backend, "answer");
    renderApp(backend, "en");
    await user.type(screen.getByLabelText(messages.en.requestLabel), "reply to Dana");
    await user.click(screen.getByRole("button", { name: messages.en.start }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("press Send");
    // Cancel has the focus: Enter alone never approves.
    expect(document.activeElement?.textContent).toBe(messages.en.confirmDeny);
    await user.click(screen.getByRole("button", { name: messages.en.confirmApprove }));
    expect(answer).toHaveBeenCalledWith(1, true);

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(messages.en["status.done"]));
    expect(screen.getByText("Sent.")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("stops a running task", async () => {
    const user = userEvent.setup();
    renderApp(mockBackend(50), "en");
    await user.type(screen.getByLabelText(messages.en.requestLabel), "reply to Dana");
    await user.click(screen.getByRole("button", { name: messages.en.start }));
    await user.click(await screen.findByRole("button", { name: messages.en.stop }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(messages.en["status.stopped"]));
    expect(screen.getByRole("button", { name: messages.en.start })).toBeTruthy();
  });

  it("has every message in both languages", () => {
    expect(Object.keys(messages.en).sort()).toEqual(Object.keys(messages.he).sort());
    for (const [key, text] of Object.entries(messages.en)) expect(text, key).not.toBe("");
  });
});
