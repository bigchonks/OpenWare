import { ensurePart } from "./ensure-part.ts";
import { findPart, type OfficePackage, readPart, relatedPart, withPart } from "./package.ts";
import { isOn, withoutProperties, withProperty } from "./properties.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** The root of a document's settings, or undefined for one without any. */
export function settingsOf(pack: OfficePackage, main: string): XmlElement | undefined {
	const part = relatedPart(pack, main, "settings");
	return part === undefined ? undefined : findPart(pack, part);
}

/** The package with a setting of the document at `main`, such as w:mirrorMargins, switched on or off. */
export function switchSetting(
	pack: OfficePackage,
	main: string,
	{ name, on }: { readonly name: string; readonly on: boolean },
): OfficePackage {
	if (isOn(findChild(settingsOf(pack, main), name)) === on) return pack;
	const { pack: holder, path } = ensurePart(pack, main, "settings");
	const root = readPart(holder, path);
	const next = on ? withProperty(root, element(name)) : withoutProperties(root, name);
	return withPart(holder, path, next);
}
