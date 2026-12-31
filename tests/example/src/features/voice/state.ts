import type { Microphones, Openware } from "@openware/tool-sdk";
import { createSignal, onCleanup } from "solid-js";
import { attempt } from "../../shared/attempt.ts";

/** Recording from a microphone, of which only the length and the loudest sample are kept. */
export function createVoiceState(openware: Openware) {
	const [microphones, setMicrophones] = createSignal<Microphones>({ names: [], rate: 0 });
	const [recording, setRecording] = createSignal(false);
	const [heard, setHeard] = createSignal({ seconds: 0, loudest: 0 });
	const [error, setError] = createSignal<string | null>(null);
	let stop: (() => Promise<void>) | undefined;
	onCleanup(openware.microphone.onChange(setMicrophones));
	onCleanup(() => void stop?.());
	return {
		microphones,
		recording,
		heard,
		error,
		load: () =>
			attempt(async () => void setMicrophones(await openware.microphone.list()), setError),
		record: (name: string | undefined) =>
			attempt(async () => {
				setHeard({ seconds: 0, loudest: 0 });
				stop = await openware.microphone.record({
					...(name === undefined ? {} : { name }),
					hear: ({ samples, at }) => {
						const loudest = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
						setHeard((before) => ({ seconds: at, loudest: Math.max(before.loudest, loudest) }));
					},
					ended: () => {
						setRecording(false);
						setError("The microphone stopped.");
					},
				});
				setRecording(true);
			}, setError),
		stop: () =>
			attempt(async () => {
				await stop?.();
				setRecording(false);
			}, setError),
	};
}
