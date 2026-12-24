import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, expect, it, vi } from "vitest";
import { settings } from "../settings.ts";
import { CreditsSection, creditsFrom, mostCost } from "./credits-form.tsx";

let dispose = () => {};
afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

it("takes whole numbers of credits for both plans", () => {
	expect(creditsFrom({ free: " 500 ", openware: "0" })).toEqual({ free: 500, openware: 0 });
	expect(creditsFrom({ free: "", openware: "1" })).toContain("Free plan");
	expect(creditsFrom({ free: "1", openware: "1.5" })).toContain("Openware plan");
	expect(mostCost(500)).toBe("US$0.50");
});

it("saves the amounts to the release service", async () => {
	settings.save({
		coordinatorUrl: "",
		adminToken: "",
		releaseUrl: "https://releases.test",
		releaseToken: "owner",
	});
	const sent: { url: string; init: RequestInit }[] = [];
	vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
		sent.push({ url: String(url), init });
		return Response.json({ credits: { free: 750, openware: 3000 } });
	});
	const onDone = vi.fn();
	const props = { saved: { free: 500, openware: 3000 }, onDone };
	dispose = render(() => createComponent(CreditsSection, props), document.body);
	expect(document.body.textContent).toContain("costs at most US$0.50");
	const free = document.querySelector<HTMLInputElement>('[name="credits-free"]');
	if (free === null) throw new Error("no field");
	free.value = "750";
	free.dispatchEvent(new InputEvent("input", { bubbles: true }));
	document.querySelector("form")?.requestSubmit();
	await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
	expect(sent[0]?.url).toBe("https://releases.test/admin/credits");
	expect(JSON.parse(String(sent[0]?.init.body))).toEqual({ free: 750, openware: 3000 });
});
