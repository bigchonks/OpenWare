export interface Inspection {
	name: string;
	size: number;
	checksum: string;
}

/** A plain-text report with one line per inspected file. */
export function buildReport(inspections: readonly Inspection[]): string {
	const lines = inspections.map((item) => `${item.checksum}  ${item.size}  ${item.name}`);
	return `${["adler32   bytes  name", ...lines].join("\n")}\n`;
}
