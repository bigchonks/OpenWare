/** How much each spreading setting, light, normal or aggressive, spreads: larger is less. */
const SPREAD_FACTORS = [15, 10, 5];

/** How a band's shape is spread: its pulses, the spreading setting, its short blocks, and 1 before quantising or -1 after. */
export interface Rotation {
	pulses: number;
	/** 0 for none, then 1 to 3 for light, normal and aggressive. */
	spread: number;
	blocks: number;
	direction: number;
}

/** Rotates neighbouring pairs `stride` apart by the angle of cosine `c` and sine `s`, forwards then back. */
function rotatePairs(x: Float64Array, stride: number, c: number, s: number): void {
	const turn = (i: number) => {
		const [first, second] = [x[i] ?? 0, x[i + stride] ?? 0];
		x[i + stride] = c * second + s * first;
		x[i] = c * first - s * second;
	};
	for (let i = 0; i < x.length - stride; i++) turn(i);
	for (let i = x.length - 2 * stride - 1; i >= 0; i--) turn(i);
}

/** The stride of the second rotation, about √(length / blocks), or 0 for a band too short for one. */
function secondStride(length: number, blocks: number): number {
	if (length < 8 * blocks) return 0;
	let stride = 1;
	while ((stride * stride + stride) * blocks + (blocks >> 2) < length) stride++;
	return stride;
}

/** The rotations of one block: by the angle between neighbours, then `stride` apart; undone in the other order. */
function rotateBlock(
	part: Float64Array,
	{ stride, c, s, direction }: Record<string, number>,
): void {
	const [cos = 1, sin = 0, second = 0] = [c, s, stride];
	if (direction === undefined || direction > 0) {
		rotatePairs(part, 1, cos, -sin);
		if (second > 0) rotatePairs(part, second, sin, -cos);
		return;
	}
	if (second > 0) rotatePairs(part, second, sin, cos);
	rotatePairs(part, 1, cos, sin);
}

/**
 * Spreads the energy of a band's shape before it is quantised with `pulses` pulses, or undoes that
 * after it is decoded, as libopus's exp_rotation does: the fewer the pulses, the more a lone peak
 * is spread. Each short block of the band is rotated on its own.
 */
export function expRotation(x: Float64Array, rotation: Rotation): void {
	const { pulses, spread, blocks, direction } = rotation;
	if (2 * pulses >= x.length || spread === 0) return;
	const factor = SPREAD_FACTORS[spread - 1] ?? 10;
	const gain = x.length / (x.length + factor * pulses);
	const theta = 0.5 * gain * gain;
	const c = Math.cos(0.5 * Math.PI * theta);
	const s = Math.cos(0.5 * Math.PI * (1 - theta));
	const stride = secondStride(x.length, blocks);
	const length = Math.floor(x.length / blocks);
	for (let block = 0; block < blocks; block++) {
		rotateBlock(x.subarray(block * length, (block + 1) * length), { stride, c, s, direction });
	}
}
