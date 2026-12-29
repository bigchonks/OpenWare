import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { releases } from "../../releases.ts";
import { AboutPage } from "./about-page.tsx";

const entry = (id: string, name: string) => ({
	...{ id, name, description: "", project: id, capabilities: [], telemetry_events: [] },
	...{ build: "a".repeat(32), commit: "b".repeat(40) },
});
const manifest = {
	environment: "production",
	tools_origin: "https://{tool}.tools.example",
	release: {
		...{ id: "r1", environment: "production", commit: "b".repeat(40), origin: "build", from: null },
		...{
			created_at: "2026-12-29T10:00:00Z",
			tools: [entry("press", "Press"), entry("sound", "Sound")],
		},
	},
};
let projects: Record<string, unknown> = {};
let dispose = () => {};

beforeEach(() => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (address: string) =>
			Response.json(address.endsWith("progress.json") ? { projects } : manifest),
		),
	);
});
afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

async function mount(): Promise<HTMLElement> {
	const root = document.createElement("div");
	document.body.append(root);
	dispose = render(() => <AboutPage />, root);
	await releases.load();
	return root;
}

it("says how it works, and how far the apps are that something is counted of", async () => {
	projects = { press: { met: 520, total: 1048 }, sound: { met: 0, total: 335 } };
	const root = await mount();
	expect(root.querySelectorAll(".about-steps > li")).toHaveLength(4);
	await vi.waitFor(() => expect(root.querySelector(".about-built")).not.toBeNull());
	const rows = [...root.querySelectorAll(".about-built > li")].map((row) => row.textContent);
	expect(rows).toEqual(["Press49%"]);
	expect(root.querySelector(".about-built a")?.getAttribute("href")).toBe("/apps/press");
	expect(root.querySelectorAll(".orbit__tile").length).toBeGreaterThanOrEqual(8);
	expect(root.querySelector(".orbit")?.getAttribute("aria-hidden")).toBe("true");
});

it("leaves the numbers out where the site knows none", async () => {
	projects = {};
	const root = await mount();
	await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith("/releases/progress.json"));
	await new Promise((done) => setTimeout(done));
	expect(root.querySelector("#about-built")).toBeNull();
});
