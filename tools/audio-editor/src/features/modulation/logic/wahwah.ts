interface WahwahSettings {
	lfoFrequency: number;
	depth: number;
	resonance: number;
	wahFrequencyOffset: number;
	outputGain: number;
	phase: number;
}

type Section = [number, number, number, number, number];

const LFO_SKIP = 30;

function section(angle: number, settings: WahwahSettings): Section {
	const [depth, offset] = [settings.depth / 100, settings.wahFrequencyOffset / 100];
	const sweep = ((1 + Math.cos(angle)) / 2) * depth * (1 - offset) + offset;
	const omega = Math.PI * Math.exp((sweep - 1) * 6);
	const [sin, cos] = [Math.sin(omega), Math.cos(omega)];
	const alpha = sin / (2 * settings.resonance);
	const a0 = 1 + alpha;
	return [
		(1 - cos) / 2 / a0,
		(1 - cos) / a0,
		(1 - cos) / 2 / a0,
		(-2 * cos) / a0,
		(1 - alpha) / a0,
	];
}

/** One channel through a resonant low-pass whose cutoff an LFO sweeps. */
export function wahwah(
	samples: Float32Array,
	settings: WahwahSettings,
	rate: number,
): Float32Array {
	const step = (settings.lfoFrequency * 2 * Math.PI) / rate;
	const level = 10 ** (settings.outputGain / 20);
	let [b0, b1, b2, a1, a2] = [0, 0, 0, 0, 0];
	let [x1, x2, y1, y2, count] = [0, 0, 0, 0, 0];
	return samples.map((x) => {
		if (count++ % LFO_SKIP === 0)
			[b0, b1, b2, a1, a2] = section(count * step + settings.phase, settings);
		const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
		[x2, x1, y2, y1] = [x1, x, y1, y];
		return Math.max(-1, Math.min(1, y)) * level;
	});
}
