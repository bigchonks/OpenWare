import { FONT_FAMILIES, loadFont } from "@openware/typesetting";

/** A choice of a box for fonts: what text.font takes, the name shown, and how it is drawn. */
export interface FontChoice {
	readonly value: string;
	readonly label: string;
	readonly sample: Readonly<Record<string, string>>;
}

/** A choice that shows its name in a font. */
export function fontChoice(value: string, label = value, font = value): FontChoice {
	return { value, label, sample: { "font-family": `"${font}"` } };
}

/** Every font of the app by its name. */
export function allFontChoices(): FontChoice[] {
	const names = [...FONT_FAMILIES].sort((one, other) => one.localeCompare(other, "en"));
	return names.map((name) => fontChoice(name));
}

const sampleFonts = new Set<string>();

/** Gives the browser the regular style of every font of the app, to draw each name in itself. */
export async function showFontSamples(): Promise<void> {
	const missing = FONT_FAMILIES.filter((family) => !sampleFonts.has(family));
	for (const family of missing) sampleFonts.add(family);
	await Promise.allSettled(
		missing.map(async (family) => {
			document.fonts.add(new FontFace(family, await loadFont(family)));
		}),
	);
}
