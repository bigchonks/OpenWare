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

/** Reads inspection history saved in scratch storage. Returns an empty list for missing or bad data. */
export function parseHistory(data: ArrayBuffer | null): Inspection[] {
	if (data === null) return [];
	try {
		const parsed: unknown = JSON.parse(new TextDecoder().decode(data));
		return Array.isArray(parsed) ? parsed.filter(isInspection) : [];
	} catch {
		return [];
	}
}
