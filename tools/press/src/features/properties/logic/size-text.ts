const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;

/** The size of a file as a reader says it, such as 12.5 kB. */
export function sizeText(bytes: number): string {
	const power = Math.floor(Math.log10(Math.max(1, bytes)) / 3);
	const at = Math.min(power, UNITS.length - 1);
	return (bytes / 1000 ** at).toLocaleString(undefined, {
		style: "unit",
		unit: UNITS[at],
		unitDisplay: at === 0 ? "long" : "short",
		maximumFractionDigits: 1,
	});
}
