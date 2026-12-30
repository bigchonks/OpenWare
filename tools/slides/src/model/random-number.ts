/** The highest number that every kind of id in a presentation allows. */
const HIGHEST = 2 ** 31 - 1;

/** The numbers to draw from, both ends among them. */
interface NumberRange {
	readonly least: number;
	readonly most?: number;
}

/**
 * A number for something new, drawn at random. The next free one would be the same for two people
 * who add something to a presentation at the same moment. `isTaken` tells those that are in use.
 */
export function randomNumber(
	{ least, most = HIGHEST }: NumberRange,
	isTaken: (number: number) => boolean,
): number {
	let number: number;
	do {
		number = least + Math.floor(Math.random() * (most - least + 1));
	} while (isTaken(number));
	return number;
}
