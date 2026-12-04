import picomatch from "picomatch";
import type { StyleRules } from "../config.ts";
import { tokenizeValue, unitOf, type ValueToken } from "./css.ts";
import { COLOR_FUNCTIONS, COLOR_NAMES, isHexColor, takesColor } from "./css-colors.ts";
import { code } from "./types.ts";

/** Stands for text that code computes at runtime, such as `${size}` in a template literal. */
export const DYNAMIC = "__dynamic__";

export interface StyleSettings {
	prefix: string;
	tokens: ReadonlySet<string>;
	allowedColors: ReadonlySet<string>;
	fontFamilyTokens: string[];
	isFontFamilyToken: (name: string) => boolean;
	isFontSizeToken: (name: string) => boolean;
	fontSizeUnits: ReadonlySet<string>;
}

export interface Problem {
	rule: string;
	message: string;
	/** Offset in the declaration value. */
	offset: number;
}

const VAR = /var\(\s*(--[\w-]+)\s*\)/gi;
const MATH = new Set(["calc(", "min(", "max(", "clamp("]);
const FONT_KEYWORDS = new Set(
	`normal italic oblique bold bolder lighter small-caps condensed expanded ultra-condensed
	extra-condensed semi-condensed semi-expanded extra-expanded ultra-expanded`.split(/\s+/),
);
/** Tokens the `font` shorthand may hold besides the size and family tokens. */
const SHORTHAND_TOKEN = /^(?:font-weight-|line-height(?:-|$))/;
const ANGLE_UNITS = new Set(["deg", "grad", "rad", "turn"]);
const DOCS = "See docs/styling.md.";

export function styleSettings(
	rules: StyleRules,
	prefix: string,
	tokens: Iterable<string>,
): StyleSettings {
	const isFontSizeToken = picomatch(rules.fontSizeTokens);
	return {
		prefix,
		tokens: new Set(tokens),
		allowedColors: new Set(rules.colorKeywords.map((keyword) => keyword.toLowerCase())),
		fontFamilyTokens: rules.fontFamilyTokens,
		isFontFamilyToken: (name: string) => rules.fontFamilyTokens.includes(name),
		isFontSizeToken: (name: string) => isFontSizeToken(name),
		fontSizeUnits: new Set(rules.fontSizeUnits.map((unit) => unit.toLowerCase())),
	};
}

function editDistance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i += 1) {
		const current = [i];
		for (let j = 1; j <= b.length; j += 1) {
			const replace = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
			current.push(Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, replace));
		}
		previous = current;
	}
	return previous[b.length] ?? 0;
}

function unknownToken(name: string, settings: StyleSettings): string {
	const near = [...settings.tokens]
		.map((token) => ({ token, distance: editDistance(name, token) }))
		.filter(({ distance }) => distance <= 2)
		.sort((a, b) => a.distance - b.distance)[0];
	const hint =
		near === undefined ? "" : ` Did you mean ${code(`${settings.prefix}${near.token}`)}?`;
	return `${code(`${settings.prefix}${name}`)} is not a theme token, so it is always empty.${hint} The tokens are listed in packages/tool-sdk/README.md. ${DOCS}`;
}

function tokenProblems(tokens: ValueToken[], settings: StyleSettings): Problem[] {
	return tokens.flatMap((token, index) => {
		const next = tokens[index + 1];
		if (token.text.toLowerCase() !== "var(" || next === undefined) return [];
		if (!next.text.startsWith(settings.prefix) || next.text.includes(DYNAMIC)) return [];
		const name = next.text.slice(settings.prefix.length);
		if (settings.tokens.has(name)) return [];
		return [
			{ rule: "style-unknown-token", offset: next.offset, message: unknownToken(name, settings) },
		];
	});
}

function isColorLiteral(token: ValueToken, keywords: boolean, settings: StyleSettings): boolean {
	const text = token.text.toLowerCase();
	if (token.kind === "hash") return isHexColor(text);
	if (token.kind === "function") return COLOR_FUNCTIONS.has(text.slice(0, -1));
	return (
		keywords && token.kind === "ident" && COLOR_NAMES.has(text) && !settings.allowedColors.has(text)
	);
}

function colorProblems(property: string, tokens: ValueToken[], settings: StyleSettings): Problem[] {
	const keywords = takesColor(property);
	return tokens.flatMap((token) => {
		if (!isColorLiteral(token, keywords, settings)) return [];
		const literal = token.kind === "function" ? `${token.text})` : token.text;
		const message = `${code(literal)} in ${code(property)} is a colour literal. Use a colour token such as ${code("var(--openware-text)")} or ${code("var(--openware-accent)")}, so the tool follows the light and dark themes. ${DOCS}`;
		return [{ rule: "style-color-literal", offset: token.offset, message }];
	});
}

function familyVars(settings: StyleSettings): string {
	return settings.fontFamilyTokens
		.map((name) => code(`var(${settings.prefix}${name})`))
		.join(" or ");
}

function familyProblems(value: string, settings: StyleSettings): Problem[] {
	const allowed = (name: string) =>
		name.includes(DYNAMIC) ||
		(name.startsWith(settings.prefix) &&
			settings.isFontFamilyToken(name.slice(settings.prefix.length)));
	const blank = (text: string) => " ".repeat(text.length);
	const rest = value
		.replace(VAR, (match, name: string) => (allowed(name) ? blank(match) : match))
		.replaceAll(DYNAMIC, blank(DYNAMIC));
	const trimmed = rest.trim();
	if (trimmed === "" || trimmed.toLowerCase() === "inherit") return [];
	const message = `${code(`font-family: ${value.trim()}`)} sets a font of its own. Use ${familyVars(settings)}, or ${code("inherit")}. ${DOCS}`;
	return [{ rule: "style-font", offset: rest.search(/\S/), message }];
}

function isFontVar(
	name: ValueToken | undefined,
	settings: StyleSettings,
	shorthand: boolean,
): boolean {
	if (name === undefined) return false;
	if (name.text.includes(DYNAMIC)) return true;
	if (!name.text.startsWith(settings.prefix)) return false;
	const token = name.text.slice(settings.prefix.length);
	if (settings.isFontSizeToken(token)) return true;
	return shorthand && (settings.isFontFamilyToken(token) || SHORTHAND_TOKEN.test(token));
}

/** A line height after `/`, or the angle after `oblique`, in the `font` shorthand. */
function isShorthandDimension(token: ValueToken, previous: ValueToken | undefined): boolean {
	const before = previous?.text.toLowerCase();
	return before === "/" || (before === "oblique" && ANGLE_UNITS.has(unitOf(token.text)));
}

function fontTokenAllowed(
	token: ValueToken,
	previous: ValueToken | undefined,
	settings: StyleSettings,
	shorthand: boolean,
): boolean {
	const text = token.text.toLowerCase();
	if (text.includes(DYNAMIC)) return true;
	switch (token.kind) {
		case "number":
		case "delim":
			return true;
		case "function":
			return MATH.has(text);
		case "percentage":
			return settings.fontSizeUnits.has("%");
		case "dimension":
			return (
				settings.fontSizeUnits.has(unitOf(text)) ||
				(shorthand && isShorthandDimension(token, previous))
			);
		case "ident":
			return text === "inherit" || (shorthand && FONT_KEYWORDS.has(text));
		default:
			return false;
	}
}

/** The first token of a `font-size` or `font` value that is not a size token, unit or keyword. */
function firstBadFontToken(
	tokens: ValueToken[],
	settings: StyleSettings,
	shorthand: boolean,
): ValueToken | undefined {
	for (let index = 0; index < tokens.length; index += 1) {
		const token = tokens[index];
		if (token === undefined) break;
		if (token.text.toLowerCase() === "var(") {
			const name = tokens[index + 1];
			if (!isFontVar(name, settings, shorthand)) return name ?? token;
			index += 1;
		} else if (!fontTokenAllowed(token, tokens[index - 1], settings, shorthand)) {
			return token;
		}
	}
	return undefined;
}

function sizeProblems(property: string, tokens: ValueToken[], settings: StyleSettings): Problem[] {
	const shorthand = property === "font";
	const bad = firstBadFontToken(tokens, settings, shorthand);
	if (bad === undefined) return [];
	const units = [...settings.fontSizeUnits].map(code).join(", ");
	const size = `a ${code(`var(${settings.prefix}font-size-*)`)} token, ${units}`;
	const message = shorthand
		? `${code(bad.text)} in ${code("font")} sets a size or font of its own. Combine ${familyVars(settings)} with ${size}, or use ${code("font: inherit")}. ${DOCS}`
		: `${code(bad.text)} in ${code(property)} is not on the type scale. Use ${size} or ${code("inherit")}. ${DOCS}`;
	return [{ rule: "style-font", offset: bad.offset, message }];
}

function fontProblems(
	property: string,
	value: string,
	tokens: ValueToken[],
	settings: StyleSettings,
): Problem[] {
	if (property === "font-family") return familyProblems(value, settings);
	if (property !== "font-size" && property !== "font") return [];
	return sizeProblems(property, tokens, settings);
}

/** Style rule problems in one declaration, from a stylesheet or a JSX style attribute. */
export function checkDeclaration(
	property: string,
	value: string,
	settings: StyleSettings,
): Problem[] {
	const all = tokenizeValue(value);
	const bang = all.findIndex(
		(token, index) => token.text === "!" && all[index + 1]?.text.toLowerCase() === "important",
	);
	const important = bang === -1 ? undefined : all[bang];
	const tokens = important === undefined ? all : all.slice(0, bang);
	const body = important === undefined ? value : value.slice(0, important.offset);
	const problems = [
		...colorProblems(property, tokens, settings),
		...fontProblems(property, body, tokens, settings),
		...tokenProblems(tokens, settings),
	];
	if (important === undefined) return problems;
	const message = `${code("!important")} overrides the cascade, so later rules and themes cannot change the value. Use a more specific selector, or move the rule later in the file. ${DOCS}`;
	return [...problems, { rule: "style-important", offset: important.offset, message }];
}
