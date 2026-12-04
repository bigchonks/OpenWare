import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./app.tsx";

let dispose = () => {};
let host: HTMLElement;

async function goTo(hash: string): Promise<void> {
	window.location.hash = hash;
	await vi.waitFor(() =>
		expect(host.querySelector('[aria-current="page"]')?.getAttribute("href")).toBe(hash),
	);
}

beforeEach(() => {
	// No coordinator answers here: every page shows that it cannot reach one.
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => {
			throw new TypeError("Failed to fetch");
		}),
	);
	vi.stubGlobal("scrollTo", vi.fn());
	host = document.createElement("div");
	document.body.append(host);
	dispose = render(() => createComponent(App, {}), host);
});

afterEach(async () => {
	dispose();
	document.body.replaceChildren();
	if (window.location.hash !== "") {
		const back = new Promise((resolve) =>
			window.addEventListener("hashchange", resolve, { once: true }),
		);
		window.location.hash = "";
		await back;
	}
	vi.unstubAllGlobals();
});

it("names the page in the document title", async () => {
	expect(document.title).toBe("Openware subnet");
	await goTo("#/ledger");
	expect(document.title).toBe("Ledger · Openware subnet");
	await goTo("#/rounds");
	window.location.hash = "#/rounds/12";
	await vi.waitFor(() => expect(document.title).toBe("Round 12 · Openware subnet"));
});

it("moves focus to the page after navigation, not on first load", async () => {
	const main = host.querySelector("main");
	expect(document.activeElement).not.toBe(main);
	await goTo("#/spec");
	expect(document.activeElement).toBe(main);
	expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
});

it("skips to the content without leaving the page", async () => {
	await goTo("#/scores");
	(host.querySelector("nav a") as HTMLElement).focus();
	(host.querySelector(".skip-link") as HTMLElement).click();
	expect(document.activeElement).toBe(host.querySelector("main"));
	// A link to #content would have fired this and replaced the page.
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(window.location.hash).toBe("#/scores");
	expect(host.querySelector("h1")?.textContent).toBe("Miner scores and weights");
});
