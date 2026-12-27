import { choice, givenText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import type { DrawnFill } from "./fill.ts";
import { fillColour } from "./fill-colour.ts";
import { givenColour } from "./given-colour.ts";
import { PATTERN_PRESETS, PATTERNS } from "./pattern-fill.ts";
import { schemeColour } from "./shape-style.ts";
import { childElements, element, findChild, type XmlElement } from "./xml.ts";

/** The colour behind the pattern that a fill is, or undefined for another fill. */
function behindPattern({ kind, source }: DrawnFill): XmlElement | undefined {
	if (kind !== "pattern" || source === null) return undefined;
	return childElements(findChild(source, "a:bgClr"))[0];
}

/** The preset of the pattern that a fill is, as its file names it, or undefined for another fill. */
function presetOf({ kind, source }: DrawnFill): string | undefined {
	return kind === "pattern" ? source?.attributes.prst : undefined;
}

/** Reads the settings of a pattern, and gives what makes a fill a pattern with them. What they leave out stays as it is. */
export function givenPattern(args: Arguments): (fill: DrawnFill) => XmlElement {
	const names = PATTERN_PRESETS.map((preset) => PATTERNS[preset].name);
	const name = choice(args, "pattern", { choices: names, usual: undefined });
	const chosen = PATTERN_PRESETS.find((each) => PATTERNS[each].name === name);
	const given = (key: "foreground" | "background") =>
		args[key] === undefined ? undefined : givenColour(givenText(args, key), 0);
	const [foreground, background] = [given("foreground"), given("background")];
	return (fill) => {
		const front = foreground ?? fillColour(fill);
		const back = background ?? behindPattern(fill) ?? schemeColour("bg1");
		const colours = [element("a:fgClr", {}, [front]), element("a:bgClr", {}, [back])];
		const preset = chosen ?? presetOf(fill) ?? "pct5";
		return element("a:pattFill", { prst: preset }, colours);
	};
}
