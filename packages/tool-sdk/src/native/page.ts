import type { Openware } from "../client.ts";
import { isOpenwareError } from "../errors.ts";
import type { HeadlessFile, HeadlessSession, NativeResponse } from "../headless/index.ts";
import type { Microphones } from "../types.ts";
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
	/** The microphones there are now, for a tool that may record. */
	microphones: Microphones;
	/**
	 * Records from the microphone called `name`. Answers at once with what stops it. `hear` gets each
	 * piece of sound, the first once the person allowed it, and `ended` why there comes no more:
	 * `refused`, `missing` or `lost`.
	 */
	record(
		name: string,
		hear: (samples: Float32Array, at: number) => void,
		ended: (why: string) => void,
	): () => void;
	keep(name: string, data: Uint8Array): Promise<void>;
	forget(name: string): Promise<void>;
	showControls(shown: string): void;
	started(): void;
	failed(problem: unknown): void;
	/** Put there by the program: what a screen reader asks of a control. */
	act?: Act;
	/** Put there by the program: one request of the headless line protocol, with the files it
	 * names, and what takes the answer and the file a save made. */
	ask?: Ask;
}

type Ask = (
	line: string,
	files: readonly HeadlessFile[],
	reply: (answer: string, saved: Uint8Array | null) => void,
) => void;

/** The part of Openware a native tool's page uses. */
export type PageOpenware = Pick<Openware, "files" | "scratch" | "microphone" | "has"> & {
	ui: Pick<Openware["ui"], "language" | "theme">;
};

/**
 * The program's own session, for the shell's assistant. Its commands are read once, as a session
 * gives them without waiting.
 */
export async function nativeSession(page: NativePage): Promise<HeadlessSession | undefined> {
	const { ask } = page;
	if (ask === undefined) return undefined;
	let last = 0;
	const request = (body: object, files: readonly HeadlessFile[] = []) =>
		new Promise<{ result: unknown; saved: Uint8Array | null }>((resolve, reject) => {
			last += 1;
			ask(JSON.stringify({ id: last, ...body }), files, (answer, saved) => {
				const response = JSON.parse(answer) as NativeResponse;
				if (response.ok) resolve({ result: response.result, saved });
				else reject(new Error(response.error));
			});
		});
	const result = async (body: object, files?: readonly HeadlessFile[]) =>
		(await request(body, files)).result;
	const commands = (await result({ op: "commands" })) as string[];
	return {
		open: async (files) => {
			await result({ op: "open" }, files);
		},
		run: (command, { files, ...args } = {}) =>
			result({ op: "run", command, args }, files as readonly HeadlessFile[] | undefined),
		state: () => result({ op: "state" }),
		save: async (options = {}) => {
			const { result: name, saved } = await request({ op: "save", options });
			if (saved === null) throw new Error("The app saved no file");
			return { name: String(name), bytes: saved };
		},
		commands: () => commands,
	};
}

async function readKept(scratch: Openware["scratch"]): Promise<Record<string, Uint8Array>> {
	const entries = (await scratch.list()).filter((entry) => entry.path.startsWith(KEPT));
	const read = entries.map(async ({ path }) => {
		const data = await scratch.read(path);
		return data === null ? [] : [[path.slice(KEPT.length), new Uint8Array(data)] as const];
	});
	return Object.fromEntries((await Promise.all(read)).flat());
}

const NO_MICROPHONES: Microphones = { names: [], rate: 48_000 };

/** Why a recording did not start, in the word the program knows. */
function whyNot(problem: unknown): string {
	const code = isOpenwareError(problem) ? problem.code : undefined;
	if (code === "CANCELLED") return "refused";
	return code === "NOT_FOUND" ? "missing" : "lost";
}

function recordWith({ microphone }: PageOpenware): NativePage["record"] {
	return (name, hear, ended) => {
		let stopped = false;
		const recording = microphone.record({
			name,
			hear: ({ samples, at }) => {
				if (!stopped) hear(samples, at);
			},
			ended: () => {
				if (!stopped) ended("lost");
			},
		});
		recording.catch((problem: unknown) => {
			if (!stopped) ended(whyNot(problem));
		});
		return () => {
			stopped = true;
			recording.then((stop) => stop()).catch(() => {});
		};
	};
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
	const records = openware.has("audio.record");
	const microphones = records ? await openware.microphone.list() : NO_MICROPHONES;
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
			microphones,
			record: recordWith(openware),
			saveFile: (name, data) => openware.files.save({ name, data }),
			keep: (name, data) => ordered(() => openware.scratch.write(`${KEPT}${name}`, data)),
			forget: (name) => ordered(() => openware.scratch.delete(`${KEPT}${name}`)),
			showControls: (shown) => mirror.show(JSON.parse(shown) as Shown),
			started: () => resolve(page),
			failed: reject,
		};
		openware.microphone.onChange((now) => {
			page.microphones = now;
		});
		(globalThis as { openwarePage?: NativePage }).openwarePage = page;
		program().catch(reject);
	});
}
