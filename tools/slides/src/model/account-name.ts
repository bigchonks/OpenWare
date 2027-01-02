/** The longest name that an author has. */
const LONGEST_NAME = 255;

/** The name of the signed-in person, or empty where nobody is signed in. */
let name = "";

/** Takes the name that Openware gives for the signed-in person, or none where nobody is. */
export function takeAccountName(given: string | undefined): void {
	name = (given ?? "")
		.replace(/\p{Cc}/gu, "")
		.trim()
		.slice(0, LONGEST_NAME);
}

/** Who new presentations are by. */
export function accountName(): string {
	return name;
}
