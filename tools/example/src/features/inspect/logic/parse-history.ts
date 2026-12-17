import type { Inspection } from "./build-report.ts";
import { readHistory } from "./read-history.ts";

/** Reads inspection history saved in scratch storage. Returns an empty list for missing or bad data. */
export function parseHistory(data: ArrayBuffer | null): Inspection[] {
	if (data === null) return [];
	try {
		return readHistory(JSON.parse(new TextDecoder().decode(data)));
	} catch {
		return [];
	}
}
