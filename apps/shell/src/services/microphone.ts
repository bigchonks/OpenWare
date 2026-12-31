import type { HeardSound, Microphones } from "@openware/tool-sdk";
import { OpenwareError } from "@openware/tool-sdk";
import { createSignal } from "solid-js";
import type { ShellTool } from "../releases.ts";
import worklet from "./microphone-worklet.ts?worker&url";
import { type ModalOwner, modalState } from "./modal.ts";
import { appSource } from "./source.ts";

// Openware records for the apps, whose frames never get the microphone. The browser's permission is
// for all of Openware, so an app that comes later is asked about here.

/** The one microphone a browser that names none yet is known to have. */
const UNNAMED = "Microphone";
const ALLOWED_KEY = "openware.microphone";
const USUAL_RATE = 48_000;

/** What an app's recording tells it. */
export interface Hears {
	heard(sound: HeardSound): void;
	ended(): void;
}

interface Recording {
	tool: ShellTool;
	stop(): void;
}

const running = new Map<ModalOwner, Recording>();
const [recordingApps, setRecordingApps] = createSignal<readonly string[]>([]);

/** The names of the apps that record now. */
export { recordingApps };

const showRunning = () =>
	setRecordingApps([...new Set([...running.values()].map(({ tool }) => tool.name))]);

function devices(): MediaDevices | undefined {
	return (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
}

let rate: number | undefined;

/** The rate the browser hears at, which only a sound context of its own tells. */
function heardAt(): number {
	if (rate === undefined && typeof AudioContext !== "undefined") {
		const context = new AudioContext();
		rate = context.sampleRate;
		void context.close();
	}
	return rate ?? USUAL_RATE;
}

/** The browser's microphones, without the second entries it has for the one the system uses. */
async function inputs(): Promise<MediaDeviceInfo[]> {
	const all = (await devices()?.enumerateDevices()) ?? [];
	const found = all.filter(({ kind }) => kind === "audioinput");
	const usual = found.find(({ deviceId }) => deviceId === "default");
	const own = found.filter(
		({ deviceId }) => deviceId !== "default" && deviceId !== "communications",
	);
	const first = own.findIndex(({ groupId }) => groupId === usual?.groupId);
	return first > 0 ? [...own.splice(first, 1), ...own] : own.length > 0 ? own : found;
}

export async function listMicrophones(): Promise<Microphones> {
	const found = await inputs();
	const names = new Set(found.map(({ label }) => label).filter((label) => label !== ""));
	if (names.size === 0 && found.length > 0) names.add(UNNAMED);
	return { names: [...names], rate: found.length > 0 ? heardAt() : USUAL_RATE };
}

/** Tells `changed` when a microphone comes or goes, until what it returns is called. */
export function watchMicrophones(changed: () => void): () => void {
	const source = devices();
	source?.addEventListener("devicechange", changed);
	changes.add(changed);
	return () => {
		source?.removeEventListener("devicechange", changed);
		changes.delete(changed);
	};
}

const changes = new Set<() => void>();

function allowedApps(): string[] {
	try {
		const kept: unknown = JSON.parse(localStorage.getItem(ALLOWED_KEY) ?? "[]");
		return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
	} catch {
		return [];
	}
}

function allow(id: string): void {
	try {
		localStorage.setItem(ALLOWED_KEY, JSON.stringify([...new Set([...allowedApps(), id])]));
	} catch {
		// Without storage the person is asked again next time.
	}
}

/** Whether the browser lets Openware record without asking, so that it would not ask about this app. */
async function granted(): Promise<boolean> {
	try {
		const { state } = await navigator.permissions.query({ name: "microphone" as PermissionName });
		return state === "granted";
	} catch {
		return false;
	}
}

async function mayRecord(tool: ShellTool, owner: ModalOwner): Promise<boolean> {
	if (allowedApps().includes(tool.id) || !(await granted())) return true;
	const request = {
		title: "Use your microphone?",
		message: `${tool.name} wants to record from your microphone. Openware shows it for as long as the app records.`,
		confirmLabel: "Allow",
	};
	return modalState.open({ kind: "confirm", source: appSource(tool), request }, owner);
}

/** The sound as it is: calls want voices made clearer, and recordings do not. */
const AS_IT_IS = {
	autoGainControl: false,
	echoCancellation: false,
	noiseSuppression: false,
	channelCount: { ideal: 2 },
};

const PROBLEMS: Record<string, readonly ["CANCELLED" | "NOT_FOUND", string]> = {
	NotAllowedError: ["CANCELLED", "The microphone was not allowed"],
	SecurityError: ["CANCELLED", "The microphone was not allowed"],
	NotFoundError: ["NOT_FOUND", "There is no microphone"],
};

async function openStream(name: string | undefined): Promise<MediaStream> {
	const source = devices();
	if (source === undefined) throw new OpenwareError("UNAVAILABLE", "This browser does not record");
	const named =
		name === undefined ? undefined : (await inputs()).find(({ label }) => label === name);
	const from = named === undefined ? {} : { deviceId: { exact: named.deviceId } };
	try {
		return await source.getUserMedia({ audio: { ...AS_IT_IS, ...from } });
	} catch (problem) {
		const [code, message] = PROBLEMS[(problem as DOMException).name] ?? [
			"UNAVAILABLE" as const,
			"The microphone cannot be used",
		];
		throw new OpenwareError(code, message);
	}
}

/** The seconds a browser may handle at once. A busy computer loses sound that comes in small pieces. */
const LARGE_PIECES = 0.5;

/** How long the browser's sound may take to start. On a computer without any it never does. */
const START_MS = 5_000;

/** Waits for a promise, and fails when it takes too long. */
function soon(started: Promise<void>): Promise<void> {
	return new Promise((resolve, reject) => {
		const problem = new OpenwareError("UNAVAILABLE", "The browser's sound did not start");
		const timer = setTimeout(() => reject(problem), START_MS);
		started.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}

/** Hands over what a stream hears, until what it returns is called. */
async function listen(stream: MediaStream, heard: Hears["heard"]): Promise<() => void> {
	const context = new AudioContext({ sampleRate: heardAt(), latencyHint: LARGE_PIECES });
	try {
		await context.audioWorklet.addModule(worklet);
		const node = new AudioWorkletNode(context, "openware-microphone", {
			channelCount: 2,
			channelCountMode: "explicit",
			channelInterpretation: "speakers",
		});
		let first: number | undefined;
		node.port.onmessage = ({ data }: MessageEvent<HeardSound>) => {
			first ??= data.at;
			heard({ samples: data.samples, at: data.at - first });
		};
		// It gives silence. A browser runs only what leads to the speakers.
		context.createMediaStreamSource(stream).connect(node).connect(context.destination);
		await soon(context.resume());
		return () => {
			node.port.onmessage = null;
			void context.close();
		};
	} catch (problem) {
		void context.close();
		throw problem;
	}
}

/** Records for an app until `stopRecording`, in place of what it recorded before. */
export async function startRecording(
	tool: ShellTool,
	owner: ModalOwner,
	hears: Hears,
	name?: string,
): Promise<void> {
	stopRecording(owner);
	const undo: (() => void)[] = [];
	const recording: Recording = { tool, stop: () => undo.splice(0).forEach((step) => void step()) };
	running.set(owner, recording);
	const isOver = () => running.get(owner) !== recording;
	const checkOver = () => {
		if (!isOver()) return;
		recording.stop();
		throw new OpenwareError("CANCELLED", "The recording was stopped");
	};
	try {
		if (!(await mayRecord(tool, owner)))
			throw new OpenwareError("CANCELLED", "The microphone was not allowed");
		checkOver();
		const stream = await openStream(name);
		undo.push(() => {
			for (const track of stream.getTracks()) track.stop();
		});
		checkOver();
		allow(tool.id);
		undo.push(await listen(stream, hears.heard));
		checkOver();
		stream.getAudioTracks()[0]?.addEventListener("ended", () => {
			if (isOver()) return;
			stopRecording(owner);
			hears.ended();
		});
		showRunning();
		// The browser names the microphones from now on.
		for (const changed of changes) changed();
	} catch (problem) {
		recording.stop();
		if (!isOver()) running.delete(owner);
		throw problem;
	}
}

/** Ends an app's recording, or its asking for one, also when the app's session ends. */
export function stopRecording(owner: ModalOwner): void {
	const recording = running.get(owner);
	running.delete(owner);
	recording?.stop();
	showRunning();
}
