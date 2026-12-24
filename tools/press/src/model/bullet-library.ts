/** A bullet of the Bullet Library. */
export interface LibraryBullet {
	/** Its name as commands take it. */
	readonly name: (typeof NAMES)[number];
	/** The character it reads as. */
	readonly label: string;
	/** The font and the text that files write it with. */
	readonly font: string;
	readonly text: string;
}

const NAMES = [
	"Filled Round Bullets",
	"Hollow Round Bullets",
	"Filled Square Bullets",
	"Hollow Square Bullets",
	"Star Bullets",
	"Arrow Bullets",
	"Tick Bullets",
] as const;

export const FILLED_ROUND: LibraryBullet = {
	name: "Filled Round Bullets",
	label: "•",
	font: "Symbol",
	text: "\uF0B7",
};

const HOLLOW_ROUND: LibraryBullet = {
	name: "Hollow Round Bullets",
	label: "o",
	font: "Courier New",
	text: "o",
};

const FILLED_SQUARE: LibraryBullet = {
	name: "Filled Square Bullets",
	label: "▪",
	font: "Wingdings",
	text: "\uF0A7",
};

/** The Bullet Library in the order the menu shows it. */
export const BULLET_LIBRARY: readonly LibraryBullet[] = [
	FILLED_ROUND,
	HOLLOW_ROUND,
	FILLED_SQUARE,
	{ name: "Hollow Square Bullets", label: "❑", font: "Wingdings", text: "\uF071" },
	{ name: "Star Bullets", label: "❖", font: "Wingdings", text: "\uF076" },
	{ name: "Arrow Bullets", label: "➢", font: "Wingdings", text: "\uF0D8" },
	{ name: "Tick Bullets", label: "✓", font: "Wingdings", text: "\uF0FC" },
];

/** The bullets that the levels of a new list below its first have in turn. */
export const LOWER_BULLETS: readonly LibraryBullet[] = [HOLLOW_ROUND, FILLED_SQUARE, FILLED_ROUND];

const LABELS = new Map(BULLET_LIBRARY.map(({ font, text, label }) => [`${font} ${text}`, label]));

/** The character that a bullet's text in a font reads as: those of symbol fonts stand for another one. */
export function bulletCharacter(font: string | undefined, text: string): string {
	return LABELS.get(`${font} ${text}`) ?? text;
}
