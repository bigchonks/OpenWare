import type { Handlers } from "../dispatch.ts";
import { OpenwareError } from "../errors.ts";
import type { EventMap } from "../protocol.ts";
import type { HeardSound } from "../types.ts";

/** Whether the computer has a microphone, and whether the person lets the tool record. */
export type FakeMicrophone = "allowed" | "refused" | "missing";

const NAME = "Test microphone";

/** The microphone of a fake platform. */
export interface MicrophoneControls {
	/** The microphone the tool records from now, or null. */
	recordsFrom: string | null;
	setMicrophone(microphone: FakeMicrophone): void;
	/** Lets the microphone hear something, which reaches the tool while it records. */
	hears(sound: HeardSound): void;
	/** Takes the microphone away. A recording ends. */
	unplugMicrophone(): void;
}

type MicrophoneMethods = Extract<keyof Handlers, `audio.record.${string}`>;

export function createFakeMicrophone(
	start: FakeMicrophone,
	tell: <Name extends keyof EventMap>(name: Name, data: EventMap[Name]) => void,
): { controls: MicrophoneControls; handlers: Pick<Handlers, MicrophoneMethods> } {
	let microphone = start;
	const listed = () => ({ names: microphone === "missing" ? [] : [NAME], rate: 48_000 });
	const controls: MicrophoneControls = {
		recordsFrom: null,
		setMicrophone(next) {
			microphone = next;
			tell("audio.microphones.changed", listed());
		},
		hears(sound) {
			if (controls.recordsFrom !== null) tell("audio.heard", sound);
		},
		unplugMicrophone() {
			controls.setMicrophone("missing");
			if (controls.recordsFrom === null) return;
			controls.recordsFrom = null;
			tell("audio.record.ended", null);
		},
	};
	return {
		controls,
		handlers: {
			"audio.record.microphones": listed,
			"audio.record.start": ({ microphone: name = NAME }) => {
				if (microphone === "missing")
					throw new OpenwareError("NOT_FOUND", "There is no microphone");
				if (microphone === "refused")
					throw new OpenwareError("CANCELLED", "The microphone was not allowed");
				controls.recordsFrom = name;
				return null;
			},
			"audio.record.stop": () => {
				controls.recordsFrom = null;
				return null;
			},
		},
	};
}
