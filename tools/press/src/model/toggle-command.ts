import { optionalFlag } from "./arguments.ts";
import type { Command } from "./command.ts";
import { formatSelection, hasNoTextToFormat, isAllText, shownLooks } from "./format-text.ts";
import type { TextFormatting } from "./text-formatting.ts";
import type { TextLook } from "./text-look.ts";
import type { XmlElement } from "./xml.ts";

/** A formatting of text that is on or off. */
interface Toggle {
	name(): string;
	isOn(look: TextLook): boolean;
	change(formatting: TextFormatting, on: boolean): XmlElement;
}

/** The command that switches a formatting: the way `on` says, or on unless all the text has it. */
export function toggleCommand({ name, isOn, change }: Toggle): Command {
	return {
		run(args) {
			const on = optionalFlag(args, "on") ?? !isAllText(isOn);
			formatSelection(name(), (formatting) => change(formatting, on));
		},
		disabled: hasNoTextToFormat,
		pressed() {
			const looks = shownLooks();
			return looks.length > 0 && looks.every(isOn) ? name() : undefined;
		},
	};
}
