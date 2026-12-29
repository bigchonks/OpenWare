/** The most characters that initials have, as in Word. */
export const LONGEST_INITIALS = 9;

/** The first letters of the words of a name, such as AL for Ana Lima. */
export function initialsOf(name: string): string {
	const letters = name.split(/\s+/).map(([letter = ""]) => letter.toUpperCase());
	return letters.join("").slice(0, LONGEST_INITIALS);
}
