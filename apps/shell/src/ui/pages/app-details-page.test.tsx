import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../../releases.ts";
import { AppDetailsPage } from "./app-details-page.tsx";

const change = (version: string, added: string[], fixed: string[] = []) => ({
	version,
	date: "2026-11-14T12:00:00Z",
	added,
	fixed,
});

const tool = (extra: Partial<ShellTool> = {}): ShellTool => ({
	id: "editor",
	name: "Editor",
	description: "Edits audio.",
	project: "editor",
	capabilities: [],
	telemetryEvents: [],
	build: "a".repeat(32),
	commit: "b".repeat(40),
	frameSrc: "",
	browser: (extra.downloads ?? []).length === 0,
	downloads: [],
	version: null,
	changes: [],
	opens: [],
	...extra,
});

const windows = {
	os: "windows",
	arch: "x86_64",
	url: "https://editor.tools.example/build/editor-windows-x86_64.exe",
	size: 12_582_912,
	sha256: "f".repeat(64),
} as const;

describe("app details", () => {
	let dispose = () => {};
	afterEach(() => {
		dispose();
		document.body.replaceChildren();
	});

	function mount(shown: ShellTool): HTMLElement {
		const root = document.createElement("div");
		document.body.append(root);
		dispose = render(() => <AppDetailsPage tool={shown} />, root);
		return root;
	}

	const texts = (root: ParentNode, selector: string) =>
		[...root.querySelectorAll(selector)].map((element) => element.textContent?.trim());
	const section = (root: ParentNode) => root.querySelector(".app-details__changes");

	it("shows the version first in the Version card, when the app has one", () => {
		const facts = (root: ParentNode) => texts(root, "[aria-labelledby=app-version-heading] dt");
		expect(facts(mount(tool({ version: "0.1.47" })))).toEqual([
			"Version",
			"Build",
			"Source commit",
		]);
		expect(
			mount(tool({ version: "0.1.47" })).querySelector("[aria-labelledby=app-version-heading] dd")
				?.textContent,
		).toBe("0.1.47");
		expect(facts(mount(tool()))).toEqual(["Build", "Source commit"]);
	});

	it("has no What's new section without changes", () => {
		expect(section(mount(tool({ version: "0.1.47" })))).toBeNull();
	});

	it("lists the newest version's changes as New and Fixed, for a browser app too", () => {
		const root = mount(
			tool({ version: "0.1.47", changes: [change("0.1.47", ["Zoom", "Export"], ["Undo"])] }),
		);
		const shown = section(root);
		expect(shown?.getAttribute("aria-labelledby")).toBe("app-changes-heading");
		expect(shown?.querySelector("h2")?.textContent).toBe("What's new");
		expect(texts(root, ".changes h3")).toEqual(["Version 0.1.47"]);
		expect(shown?.querySelector(".changes time")?.getAttribute("datetime")).toBe(
			"2026-11-14T12:00:00Z",
		);
		expect(texts(root, ".changes h4")).toEqual(["New", "Fixed"]);
		expect(texts(root, ".changes li")).toEqual(["Zoom", "Export", "Undo"]);
		expect(shown?.querySelector("details")).toBeNull();
		expect(root.querySelector(".app-details__capabilities")).not.toBeNull();
	});

	it("leaves out an empty list, and folds earlier versions away", () => {
		const root = mount(
			tool({
				version: "0.1.47",
				changes: [
					change("0.1.47", [], ["Undo"]),
					change("0.1.46", ["Zoom"]),
					change("0.1.45", ["Import", "Export"], ["Crash"]),
				],
			}),
		);
		expect(texts(root, ".changes h4")).toEqual(["Fixed"]);
		expect(texts(root, ".changes__earlier")).toEqual(["Earlier versions"]);
		const older = [...root.querySelectorAll("details")];
		expect(older.map((entry) => entry.open)).toEqual([false, false]);
		expect(texts(root, "summary .changes__older-version")).toEqual([
			"Version 0.1.46",
			"Version 0.1.45",
		]);
		expect(older[0]?.querySelector("summary")?.textContent).toContain("1 change");
		expect(older[1]?.querySelector("summary")?.textContent).toContain("3 changes");
		expect(texts(older[1] as HTMLElement, "h4")).toEqual(["New", "Fixed"]);
		expect(texts(older[1] as HTMLElement, "li")).toEqual(["Import", "Export", "Crash"]);
	});

	it("shows a desktop app's version beside its download, above Downloads and What's new", () => {
		Object.defineProperty(navigator, "platform", { value: "Win32", configurable: true });
		const root = mount(
			tool({ downloads: [windows], version: "0.1.47", changes: [change("0.1.47", ["Zoom"])] }),
		);
		expect(root.querySelector(".app-details__actions .muted")?.textContent).toBe(
			"Version 0.1.47, 64-bit, 12 MB",
		);
		const main = root.querySelector(".app-details__main");
		expect([...(main?.children ?? [])].map((child) => child.className)).toEqual([
			"app-details__downloads",
			"app-details__changes",
		]);
		const unversioned = mount(tool({ downloads: [windows] }));
		expect(unversioned.querySelector(".app-details__actions .muted")?.textContent).toBe(
			"64-bit, 12 MB",
		);
	});

	it.each([
		["ui.theme", "are not uploaded."],
		["session.state", "While you are signed in, your work is saved to your account"],
		["cloud.save", "except where “What it can do” says otherwise"],
	] as const)("says where files go for an app with %s", (capability, said) => {
		const root = mount(tool({ capabilities: [capability] }));
		const note = root.querySelector("[aria-labelledby=app-privacy-heading] p")?.textContent;
		expect(note?.replace(/\s+/g, " ")).toContain(said);
	});

	it("shows how much of the app is built, and nothing where the site does not know", async () => {
		const answers = { projects: { editor: { met: 377, total: 618 }, sound: { met: 0, total: 9 } } };
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => Response.json(answers)),
		);
		const card = (root: ParentNode) => root.querySelector("[aria-labelledby=app-progress-heading]");
		const shown = mount(tool());
		await vi.waitFor(() => expect(card(shown)).not.toBeNull());
		expect(texts(card(shown) as Element, "p")).toEqual([
			"61% complete",
			"377 of 618 planned behaviours are built and pass their test.",
		]);
		const unknown = mount(tool({ project: "sound" }));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		await new Promise((done) => setTimeout(done));
		expect(card(unknown)).toBeNull();
		vi.unstubAllGlobals();
	});

	it("tells the Openware app's page apart: its own privacy note, and no hint to itself", () => {
		const root = mount(tool({ id: "openware", name: "Openware", downloads: [windows] }));
		expect(root.querySelector("[aria-labelledby=app-privacy-heading] p")?.textContent).toContain(
			"It asks this site which apps there are",
		);
		expect(root.querySelector(".openware-hint")).toBeNull();
		const editor = mount(tool({ downloads: [windows] }));
		expect(editor.querySelector("[aria-labelledby=app-privacy-heading] p")?.textContent).toBe(
			"Editor runs on your computer. Files you open stay on it.",
		);
	});
});
