import { createSignal } from "solid-js";
import type { OfficePackage } from "./package.ts";
import { isOn } from "./properties.ts";
import { settingsOf, switchSetting } from "./settings.ts";
import { findChild } from "./xml.ts";

/** Who makes a tracked change, and when. */
export interface Stamp {
	readonly author: string;
	/** An ISO 8601 date and time. */
	readonly date: string;
}

/** Whom changes are recorded under until a command names someone. */
export const GUEST = "Guest";

/** The setting that a file tells with whether its changes are tracked. */
const SETTING = "w:trackRevisions";

const [isTracking, setIsTracking] = createSignal(false);
const [author, setAuthor] = createSignal(GUEST);

export { isTracking, setAuthor, setIsTracking };

/** What a change made now is recorded with, or undefined while none is tracked. */
export function currentStamp(): Stamp | undefined {
	if (!isTracking()) return undefined;
	return { author: author(), date: `${new Date().toISOString().slice(0, 19)}Z` };
}

/** Whether the document at `main` was saved with its changes tracked. */
export function savedTracking(pack: OfficePackage, main: string): boolean {
	return isOn(findChild(settingsOf(pack, main), SETTING));
}

/** The package telling whether the changes of the document at `main` are tracked now. */
export function withTracking(pack: OfficePackage, main: string): OfficePackage {
	return switchSetting(pack, main, { name: SETTING, on: isTracking() });
}
