import type { OfficePackage } from "./package.ts";
import { settingsOf, withSetting } from "./settings.ts";
import { childrenNamed, element, findChild, type XmlElement } from "./xml.ts";

/** The setting that keeps values under names of a program's own, which word processors write back as they are. */
const VARIABLES = "w:docVars";

function variables(settings: XmlElement | undefined): XmlElement[] {
	return childrenNamed(findChild(settings, VARIABLES), "w:docVar");
}

/** The value that the document at `main` keeps under a name, or undefined for none. */
export function documentVariable(
	pack: OfficePackage,
	main: string,
	name: string,
): string | undefined {
	const kept = variables(settingsOf(pack, main));
	return kept.find((each) => each.attributes["w:name"] === name)?.attributes["w:val"];
}

/** The package with a value kept under a name in the document at `main`. */
export function withDocumentVariable(
	pack: OfficePackage,
	main: string,
	{ name, value }: { readonly name: string; readonly value: string },
): OfficePackage {
	const others = variables(settingsOf(pack, main)).filter(
		(each) => each.attributes["w:name"] !== name,
	);
	const kept = element("w:docVar", { "w:name": name, "w:val": value });
	return withSetting(pack, main, element(VARIABLES, {}, [...others, kept]));
}
