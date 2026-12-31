// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { createFakePlatform } from "../testing/index.ts";
import { type Control, Controls } from "./controls.ts";
import { type NativePage, nativeSession, type PageOpenware, startNative } from "./page.ts";

const root = document.createElement("div");
beforeEach(() => root.replaceChildren());

const control = (id: string, role: string, more: Partial<Control> = {}): Control => ({
	id,
	role,
	...more,
});
const shown = (...controls: Control[]) => ({ focus: "0", controls });
const element = (id: string) => root.querySelector<HTMLElement>(`[data-control="${id}"]`);

it("gives each control an element with its role, name and state, inside what holds it", () => {
	new Controls(root, () => {}).show(
		shown(
			control("1", "toolbar", {
				name: "Transport",
				box: [10, 20, 200, 40],
				children: [control("2", "button", { name: "Loop", checked: true, box: [15, 25, 30, 30] })],
			}),
			control("3", "spinbutton", { name: "Rate", now: 44100, least: 8000, most: 192000 }),
			control("4", "checkbox", { name: "Trim" }),
			control("5", "status", { name: "Result", text: "Saved" }),
		),
	);
	expect(element("2")?.parentElement).toBe(element("1"));
	expect(element("2")?.getAttribute("aria-pressed")).toBe("true");
	expect(element("2")?.style.left).toBe("5px");
	expect(element("3")?.getAttribute("aria-valuenow")).toBe("44100");
	expect(element("4")?.getAttribute("aria-checked")).toBe("false");
	expect(element("5")?.textContent).toBe("Saved");
});

it("keeps the elements of controls that stay, so a screen reader keeps its place", () => {
	const controls = new Controls(root, () => {});
	controls.show(shown(control("1", "button", { name: "Play" }), control("2", "button")));
	const play = element("1");
	const changed = vi.fn();
	const observer = new MutationObserver(changed);
	observer.observe(root, { childList: true, subtree: true });
	controls.show(shown(control("1", "button", { name: "Pause", disabled: true })));
	expect(element("1")).toBe(play);
	expect(play?.getAttribute("aria-label")).toBe("Pause");
	expect(element("2")).toBeNull();
	controls.show(shown(control("1", "button", { name: "Pause" })));
	expect(play?.hasAttribute("aria-disabled")).toBe(false);
	expect(observer.takeRecords()).toHaveLength(1);
});

it("never reads a control's name as markup", () => {
	new Controls(root, () => {}).show(shown(control("1", "text", { name: "<img src=x>" })));
	expect(root.querySelector("img")).toBeNull();
	expect(element("1")?.textContent).toBe("<img src=x>");
});

it("passes on what a screen reader presses", () => {
	const act = vi.fn();
	new Controls(root, act).show(shown(control("7", "button", { name: "Play" })));
	element("7")?.click();
	expect(act).toHaveBeenCalledWith("7", "click");
});

/** Openware with a scratch storage in memory, holding `files`. */
function openware(
	files: Map<string, Uint8Array>,
	microphone?: PageOpenware["microphone"],
): PageOpenware {
	const pause = () => new Promise((resolve) => setTimeout(resolve, Math.random() * 4));
	return {
		files: { open: vi.fn(async () => []), save: vi.fn(async () => true) },
		has: () => microphone !== undefined,
		microphone: microphone ?? { onChange: () => {} },
		scratch: {
			list: async () => [...files].map(([path, data]) => ({ path, size: data.length })),
			read: async (path: string) => files.get(path)?.slice().buffer ?? null,
			write: async (path: string, data: Uint8Array) => {
				await pause();
				files.set(path, data);
			},
			delete: async (path: string) => {
				await pause();
				files.delete(path);
			},
		},
		ui: { language: () => "de", theme: () => ({ mode: "dark", tokens: {} }) },
	} as unknown as PageOpenware;
}

const page = () => (globalThis as unknown as { openwarePage: NativePage }).openwarePage;

it("gives the program what was kept, and keeps what it writes in the order it wrote it", async () => {
	const files = new Map([
		["kept/settings.json", new Uint8Array([1])],
		["picture.png", new Uint8Array([2])],
	]);
	const canvas = document.createElement("canvas");
	await startNative(openware(files), canvas, root, async () => page().started());
	expect(page().kept).toEqual({ "settings.json": new Uint8Array([1]) });
	expect([page().language, page().theme]).toEqual(["de", "dark"]);
	const writes = [3, 4, 5].map((byte) => page().keep("settings.json", new Uint8Array([byte])));
	await Promise.all(writes);
	expect(files.get("kept/settings.json")).toEqual(new Uint8Array([5]));
	await Promise.all([page().keep("a", new Uint8Array()), page().forget("a")]);
	expect([...files.keys()]).toEqual(["kept/settings.json", "picture.png"]);
});

it("says why a program did not start", async () => {
	const canvas = document.createElement("canvas");
	const start = startNative(openware(new Map()), canvas, root, async () =>
		page().failed(new Error("No WebGL")),
	);
	await expect(start).rejects.toThrow("No WebGL");
});

it("gives the assistant the program's session through the headless line protocol", async () => {
	const asked: unknown[] = [];
	const answers: Record<string, unknown> = {
		commands: ["track.add"],
		state: { tracks: 1 },
		save: "a.wav",
	};
	const page = {
		ask: (line, files, reply) => {
			const { id, op, ...rest } = JSON.parse(line) as { id: number; op: string };
			asked.push([op, rest, files.length]);
			const refused = "command" in rest && rest.command === "track.none";
			const answer = refused
				? { id, ok: false, error: "No such command" }
				: { id, ok: true, result: answers[op] };
			reply(JSON.stringify(answer), op === "save" ? new Uint8Array([9]) : null);
		},
	} as Partial<NativePage> as NativePage;
	const session = await nativeSession(page);
	expect(session?.commands()).toEqual(["track.add"]);
	await session?.run("track.add", { at: 1, files: [{ name: "b.wav", bytes: new Uint8Array() }] });
	expect(asked.at(-1)).toEqual(["run", { command: "track.add", args: { at: 1 } }, 1]);
	await expect(session?.run("track.none")).rejects.toThrow("No such command");
	expect(await session?.state()).toEqual({ tracks: 1 });
	expect(await session?.save()).toEqual({ name: "a.wav", bytes: new Uint8Array([9]) });
	expect(await nativeSession({} as NativePage)).toBeUndefined();
});

it("records for the program, and says why it does not", async () => {
	const platform = createFakePlatform();
	const { microphone } = platform.openware;
	const canvas = document.createElement("canvas");
	await startNative(openware(new Map(), microphone), canvas, root, async () => page().started());
	expect(page().microphones.names).toEqual(["Test microphone"]);
	const [hear, ended] = [vi.fn(), vi.fn()];
	const stop = page().record("Test microphone", hear, ended);
	await vi.waitFor(() => expect(platform.recordsFrom).toBe("Test microphone"));
	platform.hears({ samples: Float32Array.of(1, -1), at: 0.5 });
	const [samples, at] = hear.mock.calls[0] ?? [];
	expect([...samples, at]).toEqual([1, -1, 0.5]);
	stop();
	await vi.waitFor(() => expect(platform.recordsFrom).toBeNull());

	// Stopped before the person answered, it does not go on.
	page().record("Test microphone", hear, ended)();
	await vi.waitFor(() => expect(platform.calls.at(-1)?.method).toBe("audio.record.stop"));
	expect(platform.recordsFrom).toBeNull();

	page().record("Test microphone", hear, ended);
	await vi.waitFor(() => expect(platform.recordsFrom).not.toBeNull());
	platform.unplugMicrophone();
	expect(ended).toHaveBeenLastCalledWith("lost");
	expect(page().microphones.names).toEqual([]);
	page().record("Test microphone", hear, ended);
	await vi.waitFor(() => expect(ended).toHaveBeenLastCalledWith("missing"));
	platform.setMicrophone("refused");
	page().record("Test microphone", hear, ended);
	await vi.waitFor(() => expect(ended).toHaveBeenLastCalledWith("refused"));
});
