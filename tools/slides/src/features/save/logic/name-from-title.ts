import { isFileName } from "./is-file-name.ts";

/** How much of a long title makes a name, in characters. */
const LONGEST = 100;

/** The file name a slide's title gives: its text, with a space for what no file name may hold. Empty when nothing is left. */
export function nameFromTitle(title: string): string {
	const characters = [...title].map((each) => (isFileName(each, each.length) ? each : " "));
	return characters.join("").replace(/\s+/g, " ").trim().slice(0, LONGEST).trimEnd();
}
