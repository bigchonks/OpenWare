import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import {
	listMicrophones,
	recordingApps,
	startRecording,
	stopRecording,
	watchMicrophones,
} from "./microphone.ts";
import { modalState } from "./modal.ts";

const tool = (id: string) => ({ id, name: `App ${id}`, project: id }) as ShellTool;
const input = (deviceId: string, label: string, groupId = deviceId) => {
	return { kind: "audioinput", deviceId, label, groupId } as MediaDeviceInfo;
};
const sound = (at: number) => ({ samples: Float32Array.of(0.5, 0.5), at });

let found: MediaDeviceInfo[];
let permission: PermissionState;
let track: EventTarget & { stop(): void };
let nodes: { port: { onmessage: ((event: { data: unknown }) => void) | null } }[];
let resume: () => Promise<void>;
const getUserMedia = vi.fn();
const closed = vi.fn();
const owners: object[] = [];

/** An app's session, whose recording ends with the test. */
function owner() {
	const made = {};
	owners.push(made);
	return made;
}

beforeEach(() => {
	localStorage.clear();
	[found, permission, nodes] = [[input("a", "Desk"), input("b", "Headset")], "prompt", []];
	resume = async () => {};
	track = Object.assign(new EventTarget(), { stop: vi.fn() });
	getUserMedia.mockReset().mockResolvedValue({
		getTracks: () => [track],
		getAudioTracks: () => [track],
	});
	closed.mockReset().mockResolvedValue(undefined);
	const source = { getUserMedia, enumerateDevices: async () => found };
	vi.stubGlobal("navigator", {
		mediaDevices: Object.assign(new EventTarget(), source),
		permissions: { query: async () => ({ state: permission }) },
	});
	vi.stubGlobal(
		"AudioContext",
		class {
			sampleRate = 44_100;
			destination = {};
			audioWorklet = { addModule: async () => {} };
			createMediaStreamSource = () => ({ connect: (node: object) => node });
			resume = () => resume();
			close = closed;
		},
	);
	vi.stubGlobal(
		"AudioWorkletNode",
		class {
			port = { onmessage: null };
			connect = () => {};
			constructor() {
				nodes.push(this);
			}
		},
	);
});
afterEach(() => {
	for (const each of owners.splice(0)) stopRecording(each);
	vi.unstubAllGlobals();
});

const hears = () => ({ heard: vi.fn(), ended: vi.fn() });

it("lists the microphones, the system's first, and one before the browser names any", async () => {
	found = [
		input("default", "Default - Headset", "h"),
		input("a", "Desk"),
		input("b", "Headset", "h"),
	];
	expect(await listMicrophones()).toEqual({ names: ["Headset", "Desk"], rate: 44_100 });
	found = [input("", "", "")];
	expect((await listMicrophones()).names).toEqual(["Microphone"]);
	found = [];
	expect((await listMicrophones()).names).toEqual([]);
});

it("records what the microphone hears and shows the app that does, until it stops", async () => {
	const [app, told, changed] = [owner(), hears(), vi.fn()];
	const stopWatching = watchMicrophones(changed);
	await startRecording(tool("audio"), app, told, "Headset");
	expect(getUserMedia.mock.calls[0]?.[0].audio).toMatchObject({
		deviceId: { exact: "b" },
		echoCancellation: false,
	});
	expect(recordingApps()).toEqual(["App audio"]);
	expect(changed).toHaveBeenCalledTimes(1);
	stopWatching();
	nodes[0]?.port.onmessage?.({ data: sound(3) });
	nodes[0]?.port.onmessage?.({ data: sound(4) });
	expect(told.heard.mock.calls.map(([{ at }]) => at)).toEqual([0, 1]);
	stopRecording(app);
	expect(track.stop).toHaveBeenCalled();
	expect(nodes[0]?.port.onmessage).toBeNull();
	expect(recordingApps()).toEqual([]);
});

it("tells the app when the microphone goes away", async () => {
	const told = hears();
	await startRecording(tool("audio"), owner(), told);
	track.dispatchEvent(new Event("ended"));
	expect(told.ended).toHaveBeenCalledTimes(1);
	expect(recordingApps()).toEqual([]);
});

it("asks about each further app once the browser asks no more", async () => {
	await startRecording(tool("audio"), owner(), hears());
	permission = "granted";
	await startRecording(tool("audio"), owner(), hears());
	expect(modalState.current()).toBeUndefined();

	const refused = startRecording(tool("other"), owner(), hears());
	await vi.waitFor(() => expect(modalState.current()).toBeDefined());
	modalState.close(false);
	await expect(refused).rejects.toMatchObject({ code: "CANCELLED" });
	expect(getUserMedia).toHaveBeenCalledTimes(2);

	const allowed = startRecording(tool("other"), owner(), hears());
	await vi.waitFor(() => expect(modalState.current()).toBeDefined());
	modalState.close(true);
	await allowed;
	await startRecording(tool("other"), owner(), hears());
	expect(getUserMedia).toHaveBeenCalledTimes(4);
});

it.each([
	["NotAllowedError", "CANCELLED"],
	["NotFoundError", "NOT_FOUND"],
	["NotReadableError", "UNAVAILABLE"],
])("says why it does not record: %s", async (name, code) => {
	getUserMedia.mockRejectedValue(new DOMException("no", name));
	await expect(startRecording(tool("audio"), owner(), hears())).rejects.toMatchObject({ code });
	expect(recordingApps()).toEqual([]);
	expect(localStorage).toHaveLength(0);
});

it("gives up when the browser's sound does not start", async () => {
	vi.useFakeTimers();
	resume = () => new Promise(() => {});
	const starting = startRecording(tool("audio"), owner(), hears());
	const refused = expect(starting).rejects.toMatchObject({ code: "UNAVAILABLE" });
	await vi.advanceTimersByTimeAsync(5_000);
	await refused;
	expect(track.stop).toHaveBeenCalled();
	expect(closed).toHaveBeenCalled();
	vi.useRealTimers();
});

it("lets go of the microphone when the recording was stopped while the browser asked", async () => {
	const app = owner();
	let answer = (_: unknown) => {};
	getUserMedia.mockReturnValue(new Promise((resolve) => (answer = resolve)));
	const starting = startRecording(tool("audio"), app, hears());
	await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalled());
	stopRecording(app);
	answer({ getTracks: () => [track], getAudioTracks: () => [track] });
	await expect(starting).rejects.toMatchObject({ code: "CANCELLED" });
	expect(track.stop).toHaveBeenCalled();
	expect(nodes).toEqual([]);
});
