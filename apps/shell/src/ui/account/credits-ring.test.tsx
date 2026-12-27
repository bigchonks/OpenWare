import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { account } from "../../services/account.ts";
import { AccountMenu } from "./account-menu.tsx";

const RENEWS = Date.UTC(2027, 0, 24);

describe("the credits ring on the account button", () => {
	let dispose = () => {};
	afterEach(() => {
		dispose();
		document.body.replaceChildren();
		vi.unstubAllGlobals();
	});

	async function open(credits?: { limit: number; left: number }) {
		const user = { id: "u", displayName: "Ada Lovelace", plan: "free" };
		const me =
			credits === undefined ? { user } : { user, credits: { ...credits, renewsAt: RENEWS } };
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => Response.json(me)),
		);
		await account.refresh();
		dispose = render(() => <AccountMenu />, document.body);
		return {
			toggle: () => document.querySelector<HTMLButtonElement>(".account-menu__toggle"),
			ring: () => document.querySelector(".credits-ring"),
			left: () => document.querySelector(".credits-ring__left")?.getAttribute("stroke-dasharray"),
		};
	}

	it("shows the share left, and follows what an answer used", async () => {
		const { toggle, ring, left } = await open({ limit: 500, left: 375 });
		expect(left()).toBe("75 100");
		expect(ring()?.hasAttribute("data-tone")).toBe(false);
		expect(toggle()?.title).toMatch(/^375 of 500 credits left\nNew credits on .*24/);
		expect(toggle()?.textContent).not.toContain("credits");

		account.setCredits({ limit: 500, left: 100, renewsAt: RENEWS });
		expect(left()).toBe("20 100");
		expect(ring()?.getAttribute("data-tone")).toBe("warning");
		expect(toggle()?.title).toContain("100 of 500 credits left");
	});

	it("is an empty red ring with no credits left, or on a plan that has none", async () => {
		const { ring, left } = await open({ limit: 500, left: 0 });
		expect(ring()?.getAttribute("data-tone")).toBe("danger");
		expect(left()).toBeUndefined();
		account.setCredits({ limit: 0, left: 0, renewsAt: RENEWS });
		expect(ring()?.getAttribute("data-tone")).toBe("danger");
		expect(left()).toBeUndefined();
	});

	it("stays full when the owner lowered the limit below what is left", async () => {
		const { left } = await open({ limit: 100, left: 300 });
		expect(left()).toBe("100 100");
	});

	it("leaves the avatar alone while the credits are not known", async () => {
		const { toggle, ring } = await open();
		expect(ring()).toBeNull();
		expect(toggle()?.title).toBe("Account");
		expect(toggle()?.querySelector(".avatar")?.textContent).toBe("AL");
	});
});
