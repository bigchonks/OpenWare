const BITRES = 3;
/** The offsets of the theta resolution, in eighth bits: the usual one, and the one of a stereo band of two bins. */
const QTHETA_OFFSET = 4;
const QTHETA_OFFSET_TWOPHASE = 16;
/** 2^(i/8) for i from 0 to 7, in Q14. */
const EXP2_EIGHTHS = [16384, 17866, 19483, 21247, 23170, 25267, 27554, 30048];

/**
 * The number of steps theta is quantised to, as libopus's compute_qn finds it, for a split of two
 * halves of `n` values each, or of a stereo band's two channels, with `bits` eighth bits and the
 * band's pulse cap, log2 of its size in eighth bits.
 */
export function thetaSteps(n: number, bits: number, pulseCap: number, stereo: boolean): number {
	const twoPhase = stereo && n === 2;
	const offset = (pulseCap >> 1) - (twoPhase ? QTHETA_OFFSET_TWOPHASE : QTHETA_OFFSET);
	const span = 2 * n - (twoPhase ? 2 : 1);
	const wanted = Math.trunc((bits + span * offset) / span);
	const limited = Math.min(bits - pulseCap - (4 << BITRES), wanted, 8 << BITRES);
	if (limited < (1 << BITRES) >> 1) return 1;
	const steps = (EXP2_EIGHTHS[limited & 7] ?? 0) >> (14 - (limited >> BITRES));
	return ((steps + 1) >> 1) << 1;
}
