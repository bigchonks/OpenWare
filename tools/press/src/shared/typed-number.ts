/** The number typed into a box, with a point or a comma and a per cent sign or none. Not a number for a text that is none. */
export function typedNumber(text: string): number {
	const written = text.trim().replace(/\s*%$/, "").replace(",", ".");
	return written === "" ? Number.NaN : Number(written);
}
