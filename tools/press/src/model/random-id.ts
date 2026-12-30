/** The highest id that a file can hold. */
const HIGHEST = 2 ** 31 - 1;

/**
 * A number from 1 to `most` that is not taken, for something that Press adds to the document. It is
 * drawn at random and never the next free one, which two people who add something at the same moment
 * would both take.
 */
export function randomId(isTaken: (id: number) => boolean, most = HIGHEST): number {
	let id: number;
	do id = 1 + Math.floor(Math.random() * most);
	while (isTaken(id));
	return id;
}
