import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const app = (id: string, name: string, extra: object = {}) => ({
	id,
	name,
	standing: "browser",
	installed: null,
	version: "0.0.9",
	size: 5_000_000,
	installable: true,
	busy: null,
	problem: null,
	notice: null,
	running: false,
	assistant: false,
	...extra,
});
const ABOUT: Record<string, string> = {
	press: "Write documents.",
	slides: "Build slide decks.",
	sound: "Cut and mix audio.",
};

describe("the Openware app's window", { timeout: 20_000 }, () => {
	let dispose = () => {};
	let asked: string[] = [];
	beforeEach(() => {
		asked = [];
	});
	afterEach(() => {
		dispose();
		document.body.replaceChildren();
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	async function open(apps: ReturnType<typeof app>[], problem: string | null = null) {
		const library = { apps, account: null, loading: false, problem, checked: 1, shortcuts: true };
		const tools = apps.map(({ id, name }) => ({
			...{ id, name, description: ABOUT[id] ?? "", project: id, browser: true },
			...{ capabilities: [], telemetry_events: [], build: "0".repeat(32), commit: "0".repeat(40) },
		}));
		const manifest = {
			environment: "staging",
			tools_origin: "openware-tool://localhost",
			release: { id: "launcher", environment: "staging", commit: "0".repeat(40), tools },
		};
		vi.stubGlobal("openwareWindow", { app: "openware", version: "0.6.0", token: "t0" });
		vi.stubGlobal(
			"fetch",
			vi.fn(async (path: string, init: RequestInit = {}) => {
				if (path.startsWith("/window/library")) {
					if (init.method === "POST") asked.push(`${path.slice(15)} ${init.body ?? ""}`.trim());
					return Response.json(library);
				}
				if (path === "/window/state")
					return Response.json({ app: "openware", updates: { supported: true, automatic: true } });
				return path === "/releases/current.json"
					? Response.json(manifest)
					: Response.json({}, { status: 404 });
			}),
		);
		const [{ render }, { Launcher }, { releases }] = await Promise.all([
			import("solid-js/web"),
			import("./launcher.tsx"),
			import("../../releases.ts"),
		]);
		const root = document.createElement("div");
		document.body.append(root);
		dispose = render(() => <Launcher />, root);
		await releases.load();
		await vi.waitFor(() => expect(root.querySelector(".quick-launch")).not.toBeNull());
		return root;
	}
	const button = (root: Element, name: string) => {
		const found = [...root.querySelectorAll("button")].find(
			(one) => (one.getAttribute("aria-label") ?? one.textContent) === name,
		);
		if (found === undefined) throw new Error(`no button ${name}`);
		return found;
	};
	const cards = (root: Element) =>
		[...root.querySelectorAll(".store-app h2")].map((name) => name.textContent);
	const type = (root: Element, text: string) => {
		const field = root.querySelector<HTMLInputElement>("#launcher-search");
		if (field === null) throw new Error("no search");
		field.value = text;
		field.dispatchEvent(new InputEvent("input", { bubbles: true }));
	};
	const APPS = [
		app("press", "Press", { standing: "installed", running: true }),
		app("slides", "Slides", { standing: "update" }),
		app("sound", "Sound"),
	];

	it("starts at Home with the installed apps, which a press opens", async () => {
		const root = await open(APPS);
		const names = [...root.querySelectorAll(".quick-app__name")].map((name) => name.textContent);
		expect(names).toEqual(["Press", "Slides"]);
		expect(root.querySelector(".store")?.closest("[hidden]")).not.toBeNull();
		expect(root.querySelectorAll(".quick-app__running")).toHaveLength(1);
		root.querySelector<HTMLElement>(".quick-app__open")?.click();
		expect(asked).toEqual(['/start {"id":"press"}']);
	});

	it("leads to the apps while none is installed", async () => {
		const root = await open([app("sound", "Sound")]);
		button(root, "Install your first app").click();
		expect(root.querySelector(".store")?.closest("[hidden]")).toBeNull();
		expect(document.activeElement?.id).toBe("launcher-search");
	});

	it("filters the cards by tag and by search", async () => {
		const root = await open(APPS);
		expect(cards(root)).toEqual(["Press", "Slides", "Sound"]);
		button(root, "Audio").click();
		expect(cards(root)).toEqual(["Sound"]);
		type(root, "press");
		expect(cards(root)).toEqual([]);
		button(root, "Show all apps").click();
		expect(cards(root)).toHaveLength(3);
		type(root, "audacity");
		expect(cards(root)).toEqual(["Sound"]);
		expect(root.querySelector(".store-app__tags")?.textContent).toBe("Audio");
	});

	it("installs, updates and opens an app from its card", async () => {
		const root = await open(APPS);
		expect(root.querySelector(".rail__count")?.textContent).toBe("1");
		button(root, "Install Sound").click();
		button(root, "Update Slides").click();
		button(root, "Open Press").click();
		expect(asked).toEqual([
			'/install {"id":"sound"}',
			'/install {"id":"slides"}',
			'/start {"id":"press"}',
		]);
	});

	it("says that an open app gets its update once it is closed", async () => {
		const root = await open([app("press", "Press", { standing: "update", running: true })]);
		await vi.waitFor(() =>
			expect(root.querySelector(".store-app__standing")?.textContent).toBe(
				"Updates when you close it",
			),
		);
	});

	it("goes through an app's menu with the arrow keys and leaves it with Escape", async () => {
		const root = await open(APPS);
		button(root, "Apps, 1 to update").click();
		const more = button(root, "More for Press");
		more.click();
		const press = (key: string) =>
			document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
		await vi.waitFor(() => expect(document.activeElement?.textContent).toBe("Show in folder"));
		press("ArrowDown");
		expect(document.activeElement?.textContent).toBe("Uninstall");
		press("ArrowDown");
		expect(document.activeElement?.textContent).toBe("Show in folder");
		press("Escape");
		expect(root.querySelector('[role="menu"]')).toBeNull();
		expect(document.activeElement).toBe(more);
	});

	it("shows an install under way, a failure, and an app with no download here", async () => {
		const root = await open([
			app("press", "Press", { busy: { kind: "installing", received: 1, total: 4 } }),
			app("slides", "Slides", { problem: "The download failed" }),
			app("sound", "Sound", { installable: false, standing: "elsewhere" }),
		]);
		const [press, slides, sound] = root.querySelectorAll(".store-app");
		expect(press?.querySelector("progress")?.value).toBe(0.25);
		expect(slides?.querySelector('[role="alert"]')?.textContent).toBe("The download failed");
		expect(sound?.textContent).toContain("Not for this computer");
		expect(sound?.querySelector("button")).toBeNull();
	});

	it("says when the platform cannot be reached", async () => {
		const root = await open([app("press", "Press", { standing: "installed" })], "No connection.");
		expect(root.querySelector(".store__offline")?.textContent).toContain(
			"No connection. Installed apps still open.",
		);
	});
});
