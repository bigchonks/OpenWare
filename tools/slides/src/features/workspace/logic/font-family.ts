import { type FontFamily, isFontFamily } from "@openware/typesetting";

/** The fonts drawn in place of familiar ones that Openware has not. */
const SUBSTITUTES: Readonly<Record<string, FontFamily>> = {
	calibri: "Carlito",
	cambria: "Caladea",
	arial: "Liberation Sans",
	helvetica: "Liberation Sans",
	"times new roman": "Liberation Serif",
	"courier new": "Liberation Mono",
};

/** The font that text in the font `name` is drawn with: itself, or its substitute. */
export function fontFamily(name: string): FontFamily {
	if (isFontFamily(name)) return name;
	const key = name.toLowerCase();
	return Object.hasOwn(SUBSTITUTES, key) ? (SUBSTITUTES[key] ?? "Inter") : "Inter";
}
