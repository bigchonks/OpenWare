import { createSignal } from "solid-js";
import type { OfficePackage } from "./package.ts";
import { isOn } from "./properties.ts";
import { settingsOf, switchSetting } from "./settings.ts";
import { findChild } from "./xml.ts";

/** The setting that a file tells with whether its spelling errors are hidden. */
const SETTING = "w:hideSpellingErrors";

/** Whether the spelling errors of the open document are hidden. */
const [isSpellingHidden, setIsSpellingHidden] = createSignal(false);

export { isSpellingHidden, setIsSpellingHidden };

/** Whether the document at `main` was saved with its spelling errors hidden. */
export function savedHiddenSpelling(pack: OfficePackage, main: string): boolean {
	return isOn(findChild(settingsOf(pack, main), SETTING));
}

/** The package telling whether the spelling errors of the document at `main` are hidden now. */
export function withHiddenSpelling(pack: OfficePackage, main: string): OfficePackage {
	return switchSetting(pack, main, { name: SETTING, on: isSpellingHidden() });
}
