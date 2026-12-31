// Runs apart from the page, in the browser's audio thread, and hands over what the microphone hears.

/** What an audio worklet has around it, which TypeScript's DOM library leaves out. */
declare const currentFrame: number;
declare const sampleRate: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor {
	readonly port: MessagePort;
}

/** Frames handed over at once, a fortieth of a second or so. */
const FRAMES = 1_024;

class Microphone extends AudioWorkletProcessor {
	private samples = new Float32Array(FRAMES * 2);
	private held = 0;

	/** Takes each next piece of sound. True keeps it running. */
	process([input]: Float32Array[][]): boolean {
		const [left, right = left] = input ?? [];
		if (left === undefined || right === undefined) return true;
		for (const [index, sample] of left.entries()) {
			this.samples[2 * this.held] = sample;
			this.samples[2 * this.held + 1] = right[index] ?? sample;
			this.held += 1;
			if (this.held === FRAMES) this.handOver(currentFrame + index + 1 - FRAMES);
		}
		return true;
	}

	private handOver(frame: number): void {
		const { samples } = this;
		this.port.postMessage({ samples, at: frame / sampleRate }, [samples.buffer]);
		this.samples = new Float32Array(FRAMES * 2);
		this.held = 0;
	}
}

registerProcessor("openware-microphone", Microphone);
