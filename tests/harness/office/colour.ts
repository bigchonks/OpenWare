// Theme colours as the Office editors' colour pickers name them, with the tints and shades of
// their palettes worked out on the colour's lightness, as those editors do.

/** The picker's name of each theme colour, by the names WordprocessingML and DrawingML give it. */
const NAMES: Record<string, string> = {
	text1: "Text 1",
	dark1: "Text 1",
	tx1: "Text 1",
	dk1: "Text 1",
	background1: "Background 1",
	light1: "Background 1",
	bg1: "Background 1",
	lt1: "Background 1",
	text2: "Text 2",
	dark2: "Text 2",
	tx2: "Text 2",
	dk2: "Text 2",
	background2: "Background 2",
	light2: "Background 2",
	bg2: "Background 2",
	lt2: "Background 2",
	accent1: "Accent 1",
	accent2: "Accent 2",
	accent3: "Accent 3",
	accent4: "Accent 4",
	accent5: "Accent 5",
	accent6: "Accent 6",
	hyperlink: "Hyperlink",
	hlink: "Hyperlink",
	followedHyperlink: "Followed Hyperlink",
	folHlink: "Followed Hyperlink",
};

/** A theme colour's name in the picker, such as Accent 1, Lighter 40%: `tint` or `shade` is the part of it that stays, from 0 to 1. */
export function themeColourName(colour: string, tint = 1, shade = 1): string {
	const name = NAMES[colour] ?? colour;
	const percent = (part: number) => Math.round((1 - part) * 100);
	if (percent(tint) > 0) return `${name}, Lighter ${percent(tint)}%`;
	return percent(shade) > 0 ? `${name}, Darker ${percent(shade)}%` : name;
}

function channels(hex: string): [number, number, number] {
	const value = Number.parseInt(hex.replace("#", ""), 16);
	return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** `hex` with its lightness (HSL) changed by `change`, as #RRGGBB. */
function relit(hex: string, change: (lightness: number) => number): string {
	const [red, green, blue] = channels(hex);
	const [high, low] = [Math.max(red, green, blue), Math.min(red, green, blue)];
	const lightness = (high + low) / 2;
	const spread = high - low;
	const saturation = spread === 0 ? 0 : spread / (1 - Math.abs(2 * lightness - 1));
	const lit = change(lightness);
	const wide = (1 - Math.abs(2 * lit - 1)) * saturation;
	const written = [red, green, blue].map((channel) => {
		const place = spread === 0 ? 0 : (channel - low) / spread;
		const value = Math.round((lit - wide / 2 + place * wide) * 255);
		return value.toString(16).padStart(2, "0");
	});
	return `#${written.join("").toUpperCase()}`;
}

/** A colour made lighter as w:themeTint does: `tint` of it stays, from 0 to 1. */
export function lighter(hex: string, tint: number): string {
	return relit(hex, (lightness) => lightness * tint + (1 - tint));
}

/** A colour made darker as w:themeShade does: `shade` of it stays, from 0 to 1. */
export function darker(hex: string, shade: number): string {
	return relit(hex, (lightness) => lightness * shade);
}
