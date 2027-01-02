import { extendedProperty } from "./extended-properties.ts";
import type { OfficePackage } from "./package.ts";

const MINUTE = 60_000;

/** The minutes that the document had been edited for when it was opened. */
let before = 0;
/** When it was opened, in milliseconds. */
let openedAt = Date.now();

/** Starts counting the time that a document is open. */
export function startEditingTime(pack: OfficePackage): void {
	before = Math.max(0, Number.parseInt(extendedProperty(pack, "TotalTime"), 10) || 0);
	openedAt = Date.now();
}

/** The whole minutes that the document has been edited for: those that its file tells and those since it was opened. */
export function editingMinutes(): number {
	return before + Math.max(0, Math.floor((Date.now() - openedAt) / MINUTE));
}
