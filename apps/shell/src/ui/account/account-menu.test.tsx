import { render } from "solid-js/web";
import { afterEach, expect, it, vi } from "vitest";
import { account } from "../../services/account.ts";
import { toastState } from "../../services/toasts.ts";
import { AccountMenu } from "./account-menu.tsx";

let dispose = () => {};
afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

it("opens from the avatar, closes on Escape and signs out from any page", async () => {
	const ada = { id: "u", displayName: "Ada Lovelace", plan: "free" };
	const fetched = vi.fn(async (_url: string, init: RequestInit) =>
		init.method === "POST" ? new Response(null, { status: 204 }) : Response.json({ user: ada }),
	);
	vi.stubGlobal("fetch", fetched);
	await account.refresh();
	dispose = render(() => <AccountMenu />, document.body);
	const toggle = document.querySelector<HTMLButtonElement>(".account-menu__toggle");
	const panel = document.getElementById("account-menu");
	if (toggle === null || panel === null) throw new Error("the menu is not on the page");

	expect(toggle.querySelector(".avatar")?.textContent).toBe("AL");
	expect(toggle.querySelector(".visually-hidden")?.textContent).toBe("Account: Ada Lovelace");
	expect(panel.hidden).toBe(true);

	toggle.click();
	expect(toggle.getAttribute("aria-expanded")).toBe("true");
	expect(panel.hidden).toBe(false);
	panel.querySelector("a")?.focus();
	panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
	expect(panel.hidden).toBe(true);
	expect(document.activeElement).toBe(toggle);

	toggle.click();
	document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
	expect(panel.hidden).toBe(true);

	toggle.click();
	[...panel.querySelectorAll("button")].find((item) => item.textContent === "Sign out")?.click();
	expect(panel.hidden).toBe(true);
	await vi.waitFor(() => expect(account.state().status).toBe("signed-out"));
	expect(fetched).toHaveBeenCalledWith(
		"/api/auth/logout",
		expect.objectContaining({ method: "POST" }),
	);
	expect(toastState.toasts().at(-1)?.message).toBe("Signed out");
});
