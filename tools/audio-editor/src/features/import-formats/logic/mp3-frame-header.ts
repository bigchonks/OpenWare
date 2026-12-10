/** What the four bytes that start an MPEG audio frame say of a Layer III frame. */
export interface Mp3FrameHeader {
	/** 1 for MPEG-1, which has two granules per frame; MPEG-2 and 2.5 have one. */
	granules: number;
	/** Index of the sample rate in the scale factor band tables: MPEG-1 44.1, 48, 32 kHz, then MPEG-2, then MPEG-2.5. */
	rateIndex: number;
	sampleRate: number;
	channels: number;
	/** 0 stereo, 1 joint stereo, 2 dual channel, 3 mono. */
	mode: number;
	/** In joint stereo: bit 1 for mid/side stereo, bit 0 for intensity stereo. */
	modeExtension: number;
	/** Whether a 16-bit CRC follows the header. */
	protected: boolean;
	/** The frame's length in bytes, header included. */
	length: number;
}

/** The bit rates of Layer III in kbps by index, for MPEG-1 and for MPEG-2 and 2.5. */
const BITRATES = [
	[0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
	[0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
];
const MPEG1_RATES = [44100, 48000, 32000];
/** The version bits: 0 for MPEG-2.5, 2 for MPEG-2, 3 for MPEG-1; 1 is reserved. */
const VERSIONS: Record<number, number> = { 0: 2, 2: 1, 3: 0 };

/** The Layer III frame header at byte `at`; undefined where none starts, or for a free bit rate frame. */
export function mp3FrameHeader(bytes: Uint8Array, at: number): Mp3FrameHeader | undefined {
	const [b0 = 0, b1 = 0, b2 = 0, b3 = 0] = bytes.subarray(at, at + 4);
	const version = VERSIONS[(b1 >> 3) & 3];
	const bitrateIndex = b2 >> 4;
	const rateCode = (b2 >> 2) & 3;
	const layerThree = ((b1 >> 1) & 3) === 1;
	if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0 || version === undefined || !layerThree) return undefined;
	if (bitrateIndex === 0 || bitrateIndex === 15 || rateCode === 3) return undefined;
	const sampleRate = (MPEG1_RATES[rateCode] ?? 0) >> version;
	const granules = version === 0 ? 2 : 1;
	const bitrate = (BITRATES[Math.min(version, 1)]?.[bitrateIndex] ?? 0) * 1000;
	const mode = b3 >> 6;
	return {
		granules,
		rateIndex: version * 3 + rateCode,
		sampleRate,
		channels: mode === 3 ? 1 : 2,
		mode,
		modeExtension: (b3 >> 4) & 3,
		protected: (b1 & 1) === 0,
		length: Math.floor((72 * granules * bitrate) / sampleRate) + ((b2 >> 1) & 1),
	};
}
