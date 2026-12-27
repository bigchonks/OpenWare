import { createComponent, createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppPage } from "./app-page.tsx";

const COMMIT = "a".repeat(40);
// biome-ignore lint/suspicious/noThenProperty: the field of a scenario in the coordinator's answer.
const steps = { given: "a file is open", when: "the user crops it", then: "it is smaller" };
const feature = (name: string, met: boolean, depends_on: string[] = []) => ({
	id: `press.${name}`,
	priority: name === "tabs" ? 2 : 1,
	value: 100,
	depends_on,
	summary: `Use ${name}`,
	criteria: [{ id: `press.${name}.edges`, met }],
});
const SPEC = {
	main_commit: COMMIT,
	projects: {
		press: {
			name: "Press",
			description: "Write documents.",
			emission_share: 0.5,
			paused: false,
			features: [
				feature("text", true),
				feature("crop", false, ["press.text"]),
				feature("tabs", false, ["press.crop"]),
			],
			bugs: [
				{ id: "press.text.bug-x", feature: "press.text", severity: "low", summary: "Lost text" },
			].map((bug) => ({ ...bug, ...steps, fixed: false })),
		},
	},
};
const words = (id: string) => ({
	criteria: [{ id: `${id}.edges`, ...steps }],
	controls: [{ role: "button", name: "Apply crop", dialog: "Crop", command: "crop.apply" }],
	commands: [{ id: "crop.apply", summary: "Crops", shortcut: ["Ctrl+K"] }],
});
const TEXT = {
	main_commit: COMMIT,
	project: "press",
	interface: ["One document at a time."],
	features: {
		"press.text": { ...words("press.text"), controls: [], commands: [] },
		"press.crop": words("press.crop"),
		"press.tabs": { ...words("press.tabs"), controls: [], commands: [] },
	},
};

let dispose = () => {};
let host: HTMLElement;
let textStatus = 200;
const requested: string[] = [];
const [shown, show] = createSignal<string | null>(null);

const listed = () => [...host.querySelectorAll(".feature-link span:nth-child(2)")].map(content);
const content = (element: Element | null) => element?.textContent ?? "";
const button = (label: string) =>
	[...host.querySelectorAll("button")].find((item) => item.textContent?.startsWith(label));

function mount(id = "press"): void {
	dispose = render(
		() =>
			createComponent(AppPage, {
				id,
				get feature() {
					return shown();
				},
			}),
		host,
	);
}

beforeEach(() => {
	textStatus = 200;
	requested.length = 0;
	show(null);
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string) => {
			const { pathname } = new URL(url);
			requested.push(pathname);
			if (pathname === "/v1/spec") return Response.json(SPEC);
			return textStatus === 200
				? Response.json(TEXT)
				: Response.json({ detail: "Not Found" }, { status: textStatus });
		}),
	);
	Element.prototype.scrollIntoView = vi.fn();
	host = document.createElement("div");
	document.body.append(host);
});

afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

it("shows the app's progress, its bugs and how it fits together", async () => {
	mount();
	await vi.waitFor(() => expect(host.textContent).toContain("One document at a time."));
	expect(content(host.querySelector("h1"))).toBe("Press");
	expect(content(host.querySelector(".percent"))).toBe("33% complete");
	expect(host.textContent).toContain("1 of 3 features complete");
	expect(host.textContent).toContain("50% of emission");
	expect(content(host.querySelector(".scenario"))).toContain("Lost text");
	expect(host.querySelectorAll(".board .cell")).toHaveLength(3);
});

it("opens a feature with its criteria in full, what it builds on and what it opens", async () => {
	show("press.crop");
	mount();
	await vi.waitFor(() => expect(content(host.querySelector(".steps"))).toContain("it is smaller"));
	const reader = host.querySelector(".reader");
	expect(content(reader)).toContain("Ready to build");
	expect(content(reader)).toContain("Worth 100");
	const links = [...host.querySelectorAll(".feature-links")].map(content);
	expect(links).toEqual(["Builds onText", "Opens the way toTabs"]);
	expect(content(reader)).toContain("Crop dialog");
	expect(content(reader)).toContain("Ctrl+K");
	expect(content(host.querySelector('.feature-list [aria-current="true"]'))).toContain("Crop");
});

it("moves the focus to the feature when another is chosen, and reads the words once", async () => {
	mount();
	await vi.waitFor(() => expect(host.textContent).toContain("One document at a time."));
	show("press.tabs");
	await vi.waitFor(() => expect(content(host.querySelector(".reader__title"))).toBe("Tabs"));
	expect(content(host.querySelector(".reader__facts"))).toContain("Waiting for Crop");
	expect(document.activeElement).toBe(host.querySelector(".reader"));
	expect(requested.filter((path) => path === "/v1/spec/press")).toHaveLength(1);
});

it("filters the features by state and by the words of their spec", async () => {
	mount();
	await vi.waitFor(() => expect(host.textContent).toContain("One document at a time."));
	expect(listed()).toEqual(["Text", "Crop", "Tabs"]);
	button("Ready")?.click();
	expect(listed()).toEqual(["Crop"]);
	button("Waiting")?.click();
	expect(listed()).toEqual(["Tabs"]);
	button("All")?.click();

	const search = host.querySelector<HTMLInputElement>('input[type="search"]');
	const type = (value: string) => {
		if (search === null) throw new Error("There is no search field.");
		search.value = value;
		search.dispatchEvent(new InputEvent("input", { bubbles: true }));
	};
	type("apply CROP");
	expect(listed()).toEqual(["Crop"]);
	type("nothing like it");
	expect(listed()).toEqual([]);
	expect(content(host.querySelector('[role="status"]'))).toBe("No feature matches.");
});

it("still lists the criteria when the words cannot be read", async () => {
	textStatus = 404;
	show("press.crop");
	mount();
	await vi.waitFor(() => expect(host.querySelector('.reader [role="alert"]')).not.toBeNull());
	expect(content(host.querySelector(".scenario"))).toContain("Edges");
	expect(host.querySelector(".steps")).toBeNull();
});

it("says when the app or the feature does not exist", async () => {
	show("press.nothing");
	mount();
	await vi.waitFor(() => expect(host.textContent).toContain("This app has no feature"));
	dispose();
	host.replaceChildren();
	mount("nothing");
	await vi.waitFor(() => expect(host.textContent).toContain("There is no app nothing"));
	expect(requested).not.toContain("/v1/spec/nothing");
});
