import type { ShellManifest, ToolRelease } from "@openware/platform/manifest";
import { afterEach, describe, expect, it, vi } from "vitest";

const entry = (id: string, extra: Partial<ToolRelease> = {}): ToolRelease => ({
	id,
	name: id === "viewer" ? "Viewer" : id,
	description: "",
	project: id,
	capabilities: [],
	telemetry_events: [],
	build: "a".repeat(32),
	commit: "c".repeat(40),
	...extra,
});
const file = (os: "windows" | "linux", name: string) => ({
	os,
	arch: "x86_64" as const,
	file: name,
	size: 9,
	sha256: "f".repeat(64),
});
const DESKTOP_VERSION = {
	browser: true as const,
	version: "0.0.31",
	downloads: [file("windows", "viewer-windows-x86_64.exe"), file("linux", "viewer.tar.gz")],
};
const OPENWARE = entry("openware", { downloads: [file("windows", "openware.exe")] });
const EDITOR = entry("editor", { downloads: [file("windows", "editor.exe")] });

describe("the desktop version of a browser app", () => {
	let dispose = () => {};
	afterEach(() => {
		dispose();
		document.body.replaceChildren();
		vi.unstubAllGlobals();
	});

	/** The page of the app `id` in a release with `tools`. */
	async function mount(id: string, tools: ToolRelease[]) {
		const manifest: ShellManifest = {
			environment: "staging",
			tools_origin: "https://{tool}.tools.example",
			release: {
				id: "20261106T000000Z-00000000",
				environment: "staging",
				created_at: "2026-11-06T00:00:00Z",
				commit: "b".repeat(40),
				origin: "build",
				from: null,
				tools,
			},
		};
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => Response.json(manifest)),
		);
		vi.resetModules();
		const [{ render }, { AppDetailsPage }, { releases }] = await Promise.all([
			import("solid-js/web"),
			import("./app-details-page.tsx"),
			import("../../releases.ts"),
		]);
		await releases.load();
		const tool = releases.find(id);
		if (tool === undefined) throw new Error(`the release has no ${id}`);
		const root = document.createElement("div");
		document.body.append(root);
		dispose = render(() => <AppDetailsPage tool={tool} />, root);
		return root;
	}

	const section = (root: Element) => root.querySelector("[aria-labelledby=app-downloads-heading]");
	const actions = (root: Element) =>
		[...root.querySelectorAll(".app-details__actions > *")].map((part) => part.textContent?.trim());

	it("is offered beside Open, with the download for the visitor's system", async () => {
		vi.stubGlobal("navigator", { platform: "Linux x86_64", userAgent: "X11; Linux x86_64" });
		const root = await mount("viewer", [entry("viewer", DESKTOP_VERSION), OPENWARE]);
		// Opening in the browser stays the page's first action.
		expect(actions(root)).toEqual([
			"Open Viewer",
			"Download for Linux",
			"Works offline",
			"Desktop version",
		]);
		const [open, download] = root.querySelectorAll<HTMLAnchorElement>(".app-details__actions a");
		expect(open?.getAttribute("href")).toBe("/t/viewer");
		expect(download?.getAttribute("href")).toBe(
			`https://viewer.tools.example/${"a".repeat(32)}/viewer.tar.gz`,
		);
		expect(download?.hasAttribute("download")).toBe(true);
	});

	it("has a section of its own, after what the app can do, that says it needs no connection", async () => {
		const root = await mount("viewer", [entry("viewer", DESKTOP_VERSION), OPENWARE]);
		const downloads = section(root);
		expect(downloads?.querySelector("h2")?.textContent).toBe("Desktop version");
		expect(downloads?.querySelector("p")?.textContent).toBe(
			"Install Viewer on your computer to use it without a connection. It opens in a window of its own. Signing in and cloud files still need a connection.",
		);
		expect(
			[...(downloads?.querySelectorAll(".download__system") ?? [])].map((name) => name.textContent),
		).toEqual(["Windows", "Linux"]);
		expect(downloads?.querySelector(".openware-hint")).not.toBeNull();
		const order = [...root.querySelectorAll(".app-details__main > section")].map(
			(part) => part.querySelector("h2")?.textContent,
		);
		expect(order).toEqual(["What it can do", "Desktop version"]);
		// The page stays a browser app's: its privacy note, and no badge of a desktop app.
		expect(root.querySelector("#app-privacy-heading")?.parentElement?.textContent).toContain(
			"Files you open are processed in your browser",
		);
		expect(root.querySelector("#app-version-heading")?.parentElement?.textContent).toContain(
			"0.0.31",
		);
	});

	it("offers no download in the header on a system it is not made for", async () => {
		vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "Macintosh" });
		const root = await mount("viewer", [entry("viewer", DESKTOP_VERSION)]);
		expect(actions(root)).toEqual(["Open Viewer", "Works offline", "Desktop version"]);
		expect(section(root)).not.toBeNull();
		expect(section(root)?.querySelector(".openware-hint")).toBeNull();
	});

	it("is not offered for a browser app without downloads", async () => {
		const root = await mount("viewer", [entry("viewer"), OPENWARE]);
		expect(section(root)).toBeNull();
		expect(actions(root)).toEqual(["Open Viewer", "Works offline"]);
	});

	it("is marked on the app's card, which still opens the app in the browser", async () => {
		const root = await mount("viewer", [entry("viewer", DESKTOP_VERSION), EDITOR]);
		const [{ render }, { AppCard }, { releases }] = await Promise.all([
			import("solid-js/web"),
			import("../app-card.tsx"),
			import("../../releases.ts"),
		]);
		const cards = document.createElement("div");
		root.append(cards);
		const stop = render(
			() => (
				<>
					<AppCard tool={releases.find("viewer") as never} />
					<AppCard tool={releases.find("editor") as never} />
				</>
			),
			cards,
		);
		const [viewer, editor] = cards.querySelectorAll(".app-card");
		expect(viewer?.querySelector(".app-card__name a")?.getAttribute("href")).toBe("/t/viewer");
		expect(
			[...(viewer?.querySelectorAll(".badge") ?? [])].map((badge) => badge.textContent),
		).toEqual(["Works offline", "Desktop version"]);
		expect(editor?.querySelector(".app-card__name a")?.getAttribute("href")).toBe("/apps/editor");
		expect(
			[...(editor?.querySelectorAll(".badge") ?? [])].map((badge) => badge.textContent),
		).toEqual(["Desktop app"]);
		stop();
	});

	it("leaves a desktop app's page as it was", async () => {
		const root = await mount("editor", [EDITOR, OPENWARE]);
		expect(section(root)?.querySelector("h2")?.textContent).toBe("Downloads");
		expect(section(root)?.querySelector(".app-details__desktop-version")).toBeNull();
		expect(root.querySelector('a[href="/t/editor"]')).toBeNull();
		expect(root.textContent).not.toContain("Desktop version");
	});
});
