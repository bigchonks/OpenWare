/** Where the scale factor bands of one sample rate start: 22 long bands, then 13 short ones, each with its end. */
export interface Mp3Bands {
	long: readonly number[];
	short: readonly number[];
}

/** The long band edges MPEG-2 at 22.05 and 16 kHz and MPEG-2.5 at 11.025 and 12 kHz share. */
const LSF_LONG = [
	0, 6, 12, 18, 24, 30, 36, 44, 54, 66, 80, 96, 116, 140, 168, 200, 238, 284, 336, 396, 464, 522,
	576,
];
/** The bands MPEG-2 at 16 kHz and MPEG-2.5 at 11.025 and 12 kHz share. */
const LSF_16K: Mp3Bands = {
	long: LSF_LONG,
	short: [0, 4, 8, 12, 18, 26, 36, 48, 62, 80, 104, 134, 174, 192],
};

/** The band edges of ISO/IEC 11172-3 and 13818-3: MPEG-1 at 44.1, 48 and 32 kHz, MPEG-2 at half those rates, MPEG-2.5 at a quarter. */
const BANDS: Mp3Bands[] = [
	{
		long: [
			0, 4, 8, 12, 16, 20, 24, 30, 36, 44, 52, 62, 74, 90, 110, 134, 162, 196, 238, 288, 342, 418,
			576,
		],
		short: [0, 4, 8, 12, 16, 22, 30, 40, 52, 66, 84, 106, 136, 192],
	},
	{
		long: [
			0, 4, 8, 12, 16, 20, 24, 30, 36, 42, 50, 60, 72, 88, 106, 128, 156, 190, 230, 276, 330, 384,
			576,
		],
		short: [0, 4, 8, 12, 16, 22, 28, 38, 50, 64, 80, 100, 126, 192],
	},
	{
		long: [
			0, 4, 8, 12, 16, 20, 24, 30, 36, 44, 54, 66, 82, 102, 126, 156, 194, 240, 296, 364, 448, 550,
			576,
		],
		short: [0, 4, 8, 12, 16, 22, 30, 42, 58, 78, 104, 138, 180, 192],
	},
	{
		long: LSF_LONG,
		short: [0, 4, 8, 12, 18, 24, 32, 42, 56, 74, 100, 132, 174, 192],
	},
	{
		long: [
			0, 6, 12, 18, 24, 30, 36, 44, 54, 66, 80, 96, 114, 136, 162, 194, 232, 278, 332, 394, 464,
			540, 576,
		],
		short: [0, 4, 8, 12, 18, 26, 36, 48, 62, 80, 104, 136, 180, 192],
	},
	LSF_16K,
	LSF_16K,
	LSF_16K,
	{
		long: [
			0, 12, 24, 36, 48, 60, 72, 88, 108, 132, 160, 192, 232, 280, 336, 400, 476, 566, 568, 570,
			572, 574, 576,
		],
		short: [0, 8, 16, 24, 36, 52, 72, 96, 124, 160, 162, 164, 166, 192],
	},
];

/** The scale factor bands of the frame header's sample rate index. */
export function mp3Bands(rateIndex: number): Mp3Bands {
	return BANDS[rateIndex] ?? (BANDS[0] as Mp3Bands);
}
