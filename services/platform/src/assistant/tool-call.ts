import type { ToolCall } from "./messages.ts";

/** What JSON has other names for, or none: "\v" is how the apps write a line break within a paragraph. */
const ESCAPED: Readonly<Record<string, string>> = {
	v: "\\u000b",
	a: "\\u0007",
	"0": "\\u0000",
	"'": "'",
};

const code = (character: string) =>
	`\\u${(character.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`;

/** The text with each string in it as JSON writes one: models put in escapes that it does not have, and line ends as they are. */
function mended(text: string): string {
	return text.replace(/"(?:[^"\\]|\\[\s\S])*"/g, (string) =>
		string
			.replace(/\\(?:u[0-9a-fA-F]{4}|[\s\S])/g, (written) => {
				const letter = written.slice(1);
				if (letter.length > 1 || /["\\/bfnrt]/.test(letter)) return written;
				return ESCAPED[letter] ?? `\\\\${letter}`;
			})
			// biome-ignore lint/suspicious/noControlCharactersInRegex: these are what JSON does not take
			.replace(/[\u0000-\u001f]/g, code),
	);
}

function read(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return JSON.parse(mended(text));
	}
}

/** A call from the arguments as the model wrote them, which may not be the object they should be. */
export function parsedCall(id: string, name: string, text: string): ToolCall {
	if (text.trim() === "") return { id, name, args: {} };
	try {
		const args = read(text);
		if (typeof args === "object" && args !== null && !Array.isArray(args))
			return { id, name, args: args as Record<string, unknown> };
	} catch {
		// answered below
	}
	return { id, name, args: {}, problem: "The arguments were not a JSON object" };
}
