/** Colours that are easy to tell apart. White text reads on each. */
const COLOURS = [
	"#b4235a",
	"#0b7285",
	"#a14a00",
	"#2b6cb0",
	"#2f7a34",
	"#7a3fc4",
	"#c92a2a",
	"#5f6b00",
	"#a61e9b",
	"#1f3a93",
	"#5c3a21",
	"#495057",
];

/** How far apart on the colour wheel, in degrees, the colours after the named ones are. */
const TURN = 137.508;

function toHex(hue: number, saturation: number, lightness: number): string {
	const reach = saturation * Math.min(lightness, 1 - lightness);
	const part = (offset: number) => {
		const at = (offset + hue / 30) % 12;
		const value = lightness - reach * Math.max(-1, Math.min(at - 3, 9 - at, 1));
		return Math.round(value * 255)
			.toString(16)
			.padStart(2, "0");
	};
	return `#${part(0)}${part(8)}${part(4)}`;
}

/** The colour of the person who has `number` in a document. No two numbers have the same. */
export function personColour(number: number): string {
	return COLOURS[number] ?? toHex((number * TURN) % 360, 0.6, 0.29);
}
