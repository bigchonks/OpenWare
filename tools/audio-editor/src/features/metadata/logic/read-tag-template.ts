/** The entities XML attribute values use, and their characters. */
const CHARACTERS: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
};

const unescaped = (text: string) =>
	text.replace(/&(amp|lt|gt|quot|apos);/g, (_, entity: string) => CHARACTERS[entity] ?? "");

/** The tag elements of a template file: each name and value. */
const TAG = /<tag\s+name="([^"]*)"\s+value="([^"]*)"\s*\/>/g;

/** The tags a template file holds, each its name and value; throws when the text is not a template. */
export function readTagTemplate(text: string): [string, string][] {
	if (!/<tags[\s>]/.test(text)) throw new Error("The file is not a metadata template.");
	return [...text.matchAll(TAG)].map(([, name = "", value = ""]) => [
		unescaped(name),
		unescaped(value),
	]);
}
