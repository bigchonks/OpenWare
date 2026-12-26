import { createSignal } from "solid-js";
import type { Arguments } from "./command.ts";
import type { GivenSettings } from "./paragraph-arguments.ts";

/** The boxes of the Find and Replace dialog that take formatting beside their text. */
export const FORMAT_BOXES = ["find", "replace"] as const;

export type FormatBox = (typeof FORMAT_BOXES)[number];

/** The formatting that text is found by, or gets in the place of what is found. */
export interface ChosenFormat {
	/** Settings of the Font dialog, by the names format.font takes. */
	readonly font?: Arguments;
	/** Settings of the Paragraph dialog. */
	readonly paragraph?: GivenSettings;
	/** The name of a style. */
	readonly style?: string;
	/** Whether it is highlighted. */
	readonly highlight?: boolean;
}

const NO_FORMAT: ChosenFormat = {};
const NO_FORMATS: Readonly<Record<FormatBox, ChosenFormat>> = {
	find: NO_FORMAT,
	replace: NO_FORMAT,
};

const [chosenFormats, setChosenFormats] = createSignal(NO_FORMATS);

export { chosenFormats };

/** Whether a format sets nothing. */
export function isPlain(format: ChosenFormat): boolean {
	return Object.keys(format).length === 0;
}

/** Gives a box its formatting, or takes it away with none. */
export function chooseFormat(box: FormatBox, format: ChosenFormat = NO_FORMAT): void {
	setChosenFormats({ ...chosenFormats(), [box]: format });
}

/** Starts a session with no formatting chosen. */
export function startFormats(): void {
	setChosenFormats(NO_FORMATS);
}
