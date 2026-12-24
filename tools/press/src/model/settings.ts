import { ensurePart } from "./ensure-part.ts";
import { findPart, type OfficePackage, readPart, relatedPart, withPart } from "./package.ts";
import { isOn, withoutProperties, withProperty } from "./properties.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** The root of a document's settings, or undefined for one without any. */
export function settingsOf(pack: OfficePackage, main: string): XmlElement | undefined {
	const part = relatedPart(pack, main, "settings");
	return part === undefined ? undefined : findPart(pack, part);
}

/** The package with the settings of the document at `main` changed, which one without any gets. */
function changeSettings(
	pack: OfficePackage,
	main: string,
	change: (settings: XmlElement) => XmlElement,
): OfficePackage {
	const { pack: holder, path } = ensurePart(pack, main, "settings");
	return withPart(holder, path, change(readPart(holder, path)));
}

/** The package with a setting of the document at `main` in place of the one of its name. */
export function withSetting(pack: OfficePackage, main: string, setting: XmlElement): OfficePackage {
	return changeSettings(pack, main, (settings) => withProperty(settings, setting));
}

/** The package without a setting of the document at `main`, such as w:view. */
export function withoutSetting(pack: OfficePackage, main: string, name: string): OfficePackage {
	return changeSettings(pack, main, (settings) => withoutProperties(settings, name));
}

/** The package with a setting of the document at `main`, such as w:mirrorMargins, switched on or off. */
export function switchSetting(
	pack: OfficePackage,
	main: string,
	{ name, on }: { readonly name: string; readonly on: boolean },
): OfficePackage {
	if (isOn(findChild(settingsOf(pack, main), name)) === on) return pack;
	return on ? withSetting(pack, main, element(name)) : withoutSetting(pack, main, name);
}
