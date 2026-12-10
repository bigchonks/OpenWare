/** One name=value pair: a name, then a JSON string, list or object, or a word up to the next space. */
const PAIR = /\s*([A-Za-z][\w-]*)=("(?:[^"\\]|\\.)*"|\[[^\]]*\]|\{[^}]*\}|[^\s"]+)\s*/y;

/** A value as JSON reads it, or as the word it is when it is not JSON, such as mp3. */
function readValue(written: string): unknown {
	try {
		return JSON.parse(written);
	} catch {
		return written;
	}
}

/** The parameters a step's text gives, written as `parametersText` writes them; throws where the text is not name=value pairs. */
export function parseParameters(text: string): Record<string, unknown> {
	const parameters: Record<string, unknown> = {};
	PAIR.lastIndex = 0;
	while (PAIR.lastIndex < text.trimEnd().length) {
		const at = PAIR.lastIndex;
		const pair = PAIR.exec(text);
		if (pair === null)
			throw new Error(`Write the parameters as name=value: ${text.slice(at, at + 40)}`);
		const [, name = "", written = ""] = pair;
		parameters[name] = readValue(written);
	}
	return parameters;
}
