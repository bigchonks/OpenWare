import { t } from "../text.ts";
import { PICKER_COLOURS, STANDARD_COLOURS } from "./text-colour.ts";

const STANDARD = Object.keys(STANDARD_COLOURS) as (keyof typeof STANDARD_COLOURS)[];

/** The colours that a list offers for text, each with its name in the language of the interface. */
export function colourChoices(): { readonly value: string; readonly label: string }[] {
	return [
		{ value: "Automatic", label: t("colour.automatic") },
		...[...PICKER_COLOURS, ...STANDARD].map((value) => ({ value, label: t(`colour.${value}`) })),
	];
}
