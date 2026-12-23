import type { Openware } from "../client.ts";
import { type Act, Controls, type Shown } from "./controls.ts";

/** The folder of the scratch storage that the tool's `openware_native::store` keeps files in. */
const KEPT = "kept/";

/** What the program finds on `globalThis.openwarePage` (packages/native-sdk/src/page.rs). */
export interface NativePage {
	canvas: HTMLCanvasElement;
	language: string;
	theme: "light" | "dark";
	kept: Record<string, Uint8Array>;
	openFiles(accept: string[], multiple: boolean): Promise<{ name: string; data: Uint8Array }[]>;
	saveFile(name: string, data: Uint8Array): Promise<boolean>;
	keep(name: string, data: Uint8Array): Promise<void>;
	forget(name: string): Promise<void>;
	showControls(shown: string): void;
	started(): void;
	failed(problem: unknown): void;
	/** Put there by the program: what a screen reader asks of a control. */
	act?: Act;
}

/** The part of Openware a native tool's page uses. */
export type PageOpenware = Pick<Openware, "files" | "scratch"> & {
	ui: Pick<Openware["ui"], "language" | "theme">;
};

async function readKept(scratch: Openware["scratch"]): Promise<Record<string, Uint8Array>> {
	const entries = (await scratch.list()).filter((entry) => entry.path.startsWith(KEPT));
	const read = entries.map(async ({ path }) => {
		const data = await scratch.read(path);
		return data === null ? [] : [[path.slice(KEPT.length), new Uint8Array(data)] as const];
	});
	return Object.fromEntries((await Promise.all(read)).flat());
}

/** Writes of the same file go one after another, so the last one made is the one kept. */
function inOrder(): (task: () => Promise<void>) => Promise<void> {
	let last = Promise.resolve();
	return (task) => {
		const next = last.then(task);
		last = next.catch(() => {});
		return next;
	};
}

/**
 * Starts a native tool in the page: gives it the canvas and what it may ask of Openware, then runs
 * `program`. Resolves once the tool shows, or rejects with why it could not start.
 */
export async function startNative(
	openware: PageOpenware,
	canvas: HTMLCanvasElement,
	controls: HTMLElement,
	program: () => Promise<unknown>,
): Promise<NativePage> {
	const ordered = inOrder();
	const kept = await readKept(openware.scratch);
	return new Promise((resolve, reject) => {
		const act: Act = (id, action, value) => page.act?.(id, action, value);
		const mirror = new Controls(controls, act);
		const page: NativePage = {
			canvas,
			language: openware.ui.language(),
			theme: openware.ui.theme().mode,
			kept,
			openFiles: async (accept, multiple) => {
				const files = await openware.files.open({ accept, multiple });
				return files.map(({ name, data }) => ({ name, data: new Uint8Array(data) }));
			},
			saveFile: (name, data) => openware.files.save({ name, data }),
			keep: (name, data) => ordered(() => openware.scratch.write(`${KEPT}${name}`, data)),
			forget: (name) => ordered(() => openware.scratch.delete(`${KEPT}${name}`)),
			showControls: (shown) => mirror.show(JSON.parse(shown) as Shown),
			started: () => resolve(page),
			failed: reject,
		};
		(globalThis as { openwarePage?: NativePage }).openwarePage = page;
		program().catch(reject);
	});
}
