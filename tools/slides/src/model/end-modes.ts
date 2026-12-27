import { setCropMode } from "./crop-mode.ts";
import { setPointMode } from "./point-mode.ts";

/** Ends what goes on with the selected object alone: cropping it, and editing its points. */
export function endModes(): void {
	setCropMode(false);
	setPointMode(false);
}
