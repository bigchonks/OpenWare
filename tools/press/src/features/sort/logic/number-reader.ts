/** A minus right before a number, which a hyphen inside a word or between two numbers is not. */
const MINUS = /(?:^|[^\p{L}\d])[-\u2212]$/u;

/** The pattern of a sign between digits. A space there may be any that keeps a line together. */
function patternOf(sign: string): string {
	return /\s/.test(sign) ? "[ \\u00A0\\u202F]" : `[${sign}]`;
}

/** The pattern of a number as a language writes it: its whole part, and its decimals after that or alone. */
function numberPattern(language: string): RegExp {
	const parts = new Intl.NumberFormat(language, {
		numberingSystem: "latn",
		useGrouping: true,
	}).formatToParts(1_234_567.8);
	const signOf = (kind: string) => parts.find(({ type }) => type === kind)?.value;
	const group = patternOf(signOf("group") ?? ",");
	const decimal = patternOf(signOf("decimal") ?? ".");
	const whole = `\\d{1,3}(?:${group}\\d{3})+(?!\\d)|\\d+`;
	return new RegExp(`(${whole})(?:${decimal}(\\d+))?|(?<![\\p{L}\\d])${decimal}(\\d+)`, "u");
}

/** Makes a function that finds the first number in a text as a language writes numbers, such as 1,250.5 in English. */
export function numberReader(language: string): (text: string) => number | undefined {
	const pattern = numberPattern(language);
	return (text) => {
		const found = pattern.exec(text);
		if (found === null) return undefined;
		const [, whole = "0", after, alone] = found;
		const decimals = after ?? alone ?? "0";
		const size = Number(`${whole.replace(/\D/g, "")}.${decimals}`);
		return MINUS.test(text.slice(0, found.index)) ? -size : size;
	};
}
