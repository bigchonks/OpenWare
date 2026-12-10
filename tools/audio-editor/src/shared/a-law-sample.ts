/** A G.711 A-law byte as the signed 16-bit sample it stands for. */
export function aLawSample(byte: number): number {
	const code = byte ^ 0x55;
	const segment = (code >> 4) & 0x07;
	const step = ((code & 0x0f) << 4) + 8;
	const magnitude = segment === 0 ? step : (step + 0x100) << (segment - 1);
	return code & 0x80 ? magnitude : -magnitude;
}
