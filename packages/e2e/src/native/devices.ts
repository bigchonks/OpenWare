import { spawn } from "node:child_process";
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
	const closed = new Promise((done) => recorder.stdout.once("close", done));
	await new Promise<void>((started, failed) => {
		recorder.once("error", failed);
		recorder.stdout.once("data", () => started());
		recorder.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
	});
	return {
		stop: async () => {
			recorder.kill("SIGINT");
			await closed;
			return toAudio(Buffer.concat(chunks));
		},
	};
}
