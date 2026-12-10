/** The synthesis window of ISO/IEC 11172-3 table B.3 from its first sample to its middle, in 65536ths, its sign aside. */
const WINDOW_BASE = [
	0, -1, -1, -1, -1, -1, -1, -2, -2, -2, -2, -3, -3, -4, -4, -5, -5, -6, -7, -7, -8, -9, -10, -11,
	-13, -14, -16, -17, -19, -21, -24, -26, -29, -31, -35, -38, -41, -45, -49, -53, -58, -63, -68,
	-73, -79, -85, -91, -97, -104, -111, -117, -125, -132, -139, -147, -154, -161, -169, -176, -183,
	-190, -196, -202, -208, -213, -218, -222, -225, -227, -228, -228, -227, -224, -221, -215, -208,
	-200, -189, -177, -163, -146, -127, -106, -83, -57, -29, 2, 36, 72, 111, 153, 197, 244, 294, 347,
	401, 459, 519, 581, 645, 711, 779, 848, 919, 991, 1064, 1137, 1210, 1283, 1356, 1428, 1498, 1567,
	1634, 1698, 1759, 1817, 1870, 1919, 1962, 2001, 2032, 2057, 2075, 2085, 2087, 2080, 2063, 2037,
	2000, 1952, 1893, 1822, 1739, 1644, 1535, 1414, 1280, 1131, 970, 794, 605, 402, 185, -45, -288,
	-545, -814, -1095, -1388, -1692, -2006, -2330, -2663, -3004, -3351, -3705, -4063, -4425, -4788,
	-5153, -5517, -5879, -6237, -6589, -6935, -7271, -7597, -7910, -8209, -8491, -8755, -8998, -9219,
	-9416, -9585, -9727, -9838, -9916, -9959, -9966, -9935, -9863, -9750, -9592, -9389, -9139, -8840,
	-8492, -8092, -7640, -7134, -6574, -5959, -5288, -4561, -3776, -2935, -2037, -1082, -70, 998,
	2122, 3300, 4533, 5818, 7154, 8540, 9975, 11455, 12980, 14548, 16155, 17799, 19478, 21189, 22929,
	24694, 26482, 28289, 30112, 31947, 33791, 35640, 37489, 39336, 41176, 43006, 44821, 46617, 48390,
	50137, 51853, 53534, 55178, 56778, 58333, 59838, 61289, 62684, 64019, 65290, 66494, 67629, 68692,
	69679, 70590, 71420, 72169, 72835, 73415, 73908, 74313, 74630, 74856, 74992, 75038,
];

/** The 512 samples of the synthesis window: the base mirrored about its middle, every other 64 negated. */
const WINDOW = Float64Array.from({ length: 512 }, (_, i) => {
	const base = WINDOW_BASE[i <= 256 ? i : 512 - i] ?? 0;
	return (Math.floor(i / 64) % 2 === 1 ? -base : base) / 65536;
});

/** The matrixing of 32 subband samples into 64 values: cos((16 + i)(2k + 1)π/64). */
const MATRIX = Array.from({ length: 64 }, (_, i) =>
	Float64Array.from({ length: 32 }, (_, k) => Math.cos(((16 + i) * (2 * k + 1) * Math.PI) / 64)),
);

/** Matrixes the subband samples of time slot `t` into the newest 64 values of `v`, after the older ones move up. */
function matrix(samples: Float64Array, t: number, v: Float64Array): void {
	v.copyWithin(64, 0, 960);
	for (let i = 0; i < 64; i++) {
		const row = MATRIX[i] as Float64Array;
		let sum = 0;
		for (let k = 0; k < 32; k++) sum += (row[k] ?? 0) * (samples[k * 18 + t] ?? 0);
		v[i] = sum;
	}
}

/** The 32 samples the window makes of the values in `v`, from its 16 blocks of 32, written from `at`. */
function window(v: Float64Array, out: Float32Array, at: number): void {
	for (let j = 0; j < 32; j++) {
		let sum = 0;
		for (let i = 0; i < 8; i++) {
			sum += (v[128 * i + j] ?? 0) * (WINDOW[64 * i + j] ?? 0);
			sum += (v[128 * i + 96 + j] ?? 0) * (WINDOW[64 * i + 32 + j] ?? 0);
		}
		out[at + j] = sum;
	}
}

/**
 * The 576 output samples of a granule of one channel from its subband samples, 18 · sb + t, by the
 * polyphase synthesis filterbank: `v` holds the channel's last 1024 matrixed values between granules.
 */
export function mp3Synthesis(samples: Float64Array, v: Float64Array): Float32Array {
	const out = new Float32Array(576);
	for (let t = 0; t < 18; t++) {
		matrix(samples, t, v);
		window(v, out, 32 * t);
	}
	return out;
}
