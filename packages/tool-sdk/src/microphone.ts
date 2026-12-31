import type { Openware } from "./client.ts";
import type { Transport } from "./transport.ts";
import type { HeardSound, Microphones } from "./types.ts";

interface Recording {
	hear(sound: HeardSound): void;
	ended?: (() => void) | undefined;
}

export function createMicrophone(transport: Transport): Openware["microphone"] {
	const listeners = new Set<(microphones: Microphones) => void>();
	let current: Recording | undefined;
	transport.on("audio.microphones.changed", (microphones) => {
		for (const listener of listeners) listener(microphones);
	});
	transport.on("audio.heard", (sound) => current?.hear(sound));
	transport.on("audio.record.ended", () => {
		const last = current;
		current = undefined;
		last?.ended?.();
	});
	return {
		list: () => transport.request("audio.record.microphones", null),
		onChange(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		async record({ name, hear, ended }) {
			const recording = { hear, ended };
			current = recording;
			const stop = async () => {
				if (current !== recording) return;
				current = undefined;
				await transport.request("audio.record.stop", null);
			};
			try {
				await transport.request(
					"audio.record.start",
					name === undefined ? {} : { microphone: name },
				);
			} catch (problem) {
				if (current === recording) current = undefined;
				throw problem;
			}
			return stop;
		},
	};
}
