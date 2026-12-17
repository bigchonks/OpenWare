import type { Inspection } from "./build-report.ts";

function isInspection(value: unknown): value is Inspection {
	if (typeof value !== "object" || value === null) return false;
	const item = value as Record<string, unknown>;
	return (
		typeof item.name === "string" &&
		typeof item.size === "number" &&
		typeof item.checksum === "string"
	);
}

/** The inspections in a list read back from storage, without the entries that are not one. Anything but a list gives none. */
export function readHistory(value: unknown): Inspection[] {
	return Array.isArray(value) ? value.filter(isInspection) : [];
}
