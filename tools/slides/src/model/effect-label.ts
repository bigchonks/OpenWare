import { t } from "../text.ts";
import { THEME_COLOURS } from "./named-colour.ts";

type TextKey = Parameters<typeof t>[0];

function isColour(name: string): name is keyof typeof THEME_COLOURS {
	return Object.hasOwn(THEME_COLOURS, name);
}

/** What the interface calls an effect, or one of its options, that commands call `name`. */
export function effectLabel(kind: "effect" | "option", name: string): string {
	// Every name of the gallery has a text, which a test makes sure of.
	const key = isColour(name) ? THEME_COLOURS[name].label : (`animation.${kind}.${name}` as TextKey);
	return t(key);
}
