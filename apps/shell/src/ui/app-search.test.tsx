import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import { isShortcut, shortcutLabel } from "../services/quick-search.ts";
import { AppSearch } from "./app-search.tsx";

const tool = (id: string, name: string, downloads: ShellTool["downloads"] = []): ShellTool => ({
	id,
	name,
	description: "",
	project: id,
	capabilities: [],
	telemetryEvents: [],
	build: "0".repeat(32),
	commit: "0".repeat(40),
	frameSrc: "",
	browser: downloads.length === 0,
	downloads,
	version: null,
	changes: [],
	opens: [],
});

const TOOLS = [
	tool("audio-editor", "Audio editor"),
	tool("pdf-toolkit", "PDF toolkit"),
	tool("audio-editor-native", "Audio editor (desktop)", [
		{
			os: "linux",
			arch: "x86_64",
			url: "https://tools.example/a",
			size: 1,
			sha256: "f".repeat(64),
		},
	]),
];
const navigate = vi.hoisted(() => vi.fn());

vi.mock("../releases.ts", () => ({
	releases: { tools: () => TOOLS, find: (id: string) => TOOLS.find((each) => each.id === id) },
}));
vi.mock("../router.ts", () => ({ router: { navigate } }));
vi.mock("../services/recent.ts", () => ({ recent: { ids: () => ["pdf-toolkit"] } }));

// jsdom lays nothing out, so it has no scrolling.
Element.prototype.scrollIntoView = () => undefined;

let dispose = () => {};
afterEach(() => {
	dispose();
	document.body.replaceChildren();
	navigate.mockClear();
});

function mount() {
	dispose = render(
		() => <AppSearch id="s" label="Search apps" placeholder="Search" />,
		document.body,
	);
	const input = document.querySelector("input") as HTMLInputElement;
	const options = () => [...document.querySelectorAll('[role="option"]')];
	return {
		input,
		names: () => options().map((option) => option.querySelector(".app-search__name")?.textContent),
		selected: () =>
			options().findIndex((option) => option.getAttribute("aria-selected") === "true"),
		type(text: string) {
			input.value = text;
			input.dispatchEvent(new InputEvent("input", { bubbles: true }));
		},
		press: (key: string) =>
			input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
	};
}

describe("the app search", () => {
	it("starts with recently used apps, then the others, then the pages", () => {
		const search = mount();
		expect(search.names()).toEqual([
			"PDF toolkit",
			"Audio editor",
			"Audio editor (desktop)",
			"All apps",
			"Files",
			"About",
			"Settings",
			"Account",
		]);
		expect(search.selected()).toBe(0);
		search.press("ArrowUp");
		expect(search.selected()).toBe(7);
	});

	it("opens the first result on Enter and finds pages by name", () => {
		const search = mount();
		search.type("pdf");
		search.press("Enter");
		expect(navigate).toHaveBeenLastCalledWith("/t/pdf-toolkit");
		search.type("sett");
		expect(search.names()).toEqual(["Settings", "Search the catalog for “sett”"]);
	});
});

describe("the quick search shortcut", () => {
	it("is Control+K, or Command+K on a Mac", () => {
		const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);
		expect(isShortcut(key({ key: "k", ctrlKey: true }))).toBe(true);
		expect(isShortcut(key({ key: "K", metaKey: true }))).toBe(true);
		expect(isShortcut(key({ key: "k" }))).toBe(false);
		expect(isShortcut(key({ key: "k", ctrlKey: true, shiftKey: true }))).toBe(false);
		expect(shortcutLabel("MacIntel")).toBe("⌘K");
		expect(shortcutLabel("Win32")).toBe("Ctrl K");
	});
});
