import { type ChildProcess, spawn } from "node:child_process";
import type { Audio } from "../audio/decode.ts";

const RATE = 44100;

/** Names of the audio devices the test session provides; see tests/harness/native-session.sh. */
export const DEVICES = {
	output: "Test Output",
	input: "Test Input",
	outputMonitor: "test_output.monitor",
} as const;

export interface Recording {
	/** Stops recording and returns what the device played, as stereo audio at 44,100 Hz. */
	stop: () => Promise<Audio>;
}

function toAudio(bytes: Buffer): Audio {
	const frames = Math.floor(bytes.length / 4);
	const channels = [new Float32Array(frames), new Float32Array(frames)];
	for (let frame = 0; frame < frames; frame++) {
		(channels[0] as Float32Array)[frame] = bytes.readInt16LE(frame * 4) / 32768;
		(channels[1] as Float32Array)[frame] = bytes.readInt16LE(frame * 4 + 2) / 32768;
	}
	return { format: "wav", sampleRate: RATE, channels, encoding: "pcm16" };
}

// Recorders from their start to their end, whether or not a first sound ever arrived.
const recorders = new Set<ChildProcess>();

/** Ends every recorder still running: one a test left without calling stop keeps buffering. */
export function stopRecorders(): void {
	for (const recorder of recorders) recorder.kill("SIGKILL");
	recorders.clear();
}

/** Starts recording what the session's Test Output device plays, once the first audio arrives. */
export async function recordOutput(): Promise<Recording> {
	const chunks: Buffer[] = [];
	const recorder = spawn("parec", [
		`--device=${DEVICES.outputMonitor}`,
		"--format=s16le",
		`--rate=${RATE}`,
		"--channels=2",
		"--raw",
		"--latency-msec=20",
	]);
	recorders.add(recorder);
	let complaint = "";
	recorder.stderr.on("data", (chunk: Buffer) => {
		complaint = (complaint + chunk.toString()).slice(-2000);
	});
	recorder.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
	// Close comes after the last of the output has been read, so a first sound is never missed.
	const closed = new Promise<string>((done) =>
		recorder.once("close", (code, signal) => {
			recorders.delete(recorder);
			done(`parec ended before any audio arrived (${signal ?? code}): ${complaint.trim()}`);
		}),
	);
	await new Promise<void>((started, failed) => {
		recorder.on("error", (error) => failed(new Error(`parec did not start: ${error.message}`)));
		recorder.stdout.once("data", () => started());
		closed.then((reason) => failed(new Error(reason)));
	});
	return {
		stop: async () => {
			recorder.kill("SIGINT");
			await closed;
			return toAudio(Buffer.concat(chunks));
		},
	};
}
