const SPECIAL = /[.+^$()|[\]\\]/g;

function translate(glob: string): string {
	let out = "";
	for (let index = 0; index < glob.length; index += 1) {
		const rest = glob.slice(index);
		if (rest.startsWith("**/")) {
			out += "(?:.*/|)";
			index += 2;
		} else if (rest.startsWith("*")) {
			out += "[^/]*";
		} else if (rest.startsWith("{")) {
			const end = glob.indexOf("}", index);
			out += `(?:${glob
				.slice(index + 1, end)
				.split(",")
				.map(translate)
				.join("|")})`;
			index = end;
		} else {
			out += (glob[index] ?? "").replace(SPECIAL, "\\$&");
		}
	}
	return out;
}

/**
 * A regular expression source for a role glob such as `tools/*\/src/main.tsx`. The tool segment
 * becomes `tool`, for example a capture group in a `from` rule or `$1` in a `to` rule.
 */
export function roleRegex(glob: string, tool: string): string {
	if (!glob.startsWith("tools/*/")) return `^${translate(glob)}$`;
	return `^tools/${tool}/${translate(glob.slice("tools/*/".length))}$`;
}

export function escapeRegex(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
