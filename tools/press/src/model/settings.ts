import { WORD_TYPE } from "./new-document.ts";
import {
	findPart,
	type OfficePackage,
	readPart,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { isOn, withoutProperties, withProperty } from "./properties.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** Where the settings of a document that came without any are kept. */
const SETTINGS = "word/settings.xml";

/** The root of a document's settings, or undefined for one without any. */
export function settingsOf(pack: OfficePackage, main: string): XmlElement | undefined {
	const part = relatedPart(pack, main, "settings");
	return part === undefined ? undefined : findPart(pack, part);
}

/** The package with an empty part for the settings of the document at `main`, in that part's namespace. */
function withSettingsPart(pack: OfficePackage, main: string): OfficePackage {
	const namespace = readPart(pack, main).attributes["xmlns:w"];
	const added = withPart(pack, SETTINGS, element("w:settings", { "xmlns:w": namespace }));
	const typed = withContentType(added, SETTINGS, `${WORD_TYPE}.settings+xml`);
	return relateParts(typed, main, "settings", SETTINGS).pack;
}

/** The package with a setting of the document at `main`, such as w:mirrorMargins, switched on or off. */
export function switchSetting(
	pack: OfficePackage,
	main: string,
	{ name, on }: { readonly name: string; readonly on: boolean },
): OfficePackage {
	if (isOn(findChild(settingsOf(pack, main), name)) === on) return pack;
	const holder = settingsOf(pack, main) === undefined ? withSettingsPart(pack, main) : pack;
	const part = relatedPart(holder, main, "settings") ?? SETTINGS;
	const root = readPart(holder, part);
	const next = on ? withProperty(root, element(name)) : withoutProperties(root, name);
	return withPart(holder, part, next);
}
