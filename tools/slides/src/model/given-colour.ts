import { t } from "../text.ts";
import { hexColour, namedColour } from "./named-colour.ts";
import { noteRecentColour } from "./recent-colours.ts";
import type { XmlElement } from "./xml.ts";

/** The element of the colour a command is given as `name`, which Recent Colours keeps when it is one by value. Throws when there is no such colour. */
export function givenColour(name: string, transparency: number): XmlElement {
	const colour = namedColour(name, transparency);
	if (colour === undefined) throw new Error(t("problem.colour", { name }));
	const hex = hexColour(name);
	if (hex !== undefined) noteRecentColour(hex);
	return colour;
}
