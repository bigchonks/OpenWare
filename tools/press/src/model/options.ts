import type { PressOptions } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { initialsOf } from "./initials.ts";

/** The options that this device keeps: all but the one that a document has of its own. */
export type DeviceOptions = Omit<PressOptions, "hideSpellingErrors">;

/** The longest name that Word records changes and comments under. */
export const LONGEST_NAME = 255;

/** Whom Press writes under while Openware tells no name. */
const GUEST = "Guest";

/** The options until the user sets them. An empty name or empty initials stand for the usual ones. */
export const USUAL_OPTIONS: DeviceOptions = {
	userName: "",
	initials: "",
	unit: "Centimetres",
	showWhiteSpace: true,
	showHighlight: true,
	showTabs: false,
	showSpaces: false,
	showParagraphMarks: false,
	showHiddenText: false,
	showOptionalHyphens: false,
	showObjectAnchors: true,
	exportDrawings: true,
	exportBackground: false,
	exportHiddenText: false,
	exportUpdateFields: false,
	checkSpelling: true,
	ignoreUppercase: true,
	ignoreNumbers: true,
	ignoreAddresses: true,
	flagRepeated: true,
	mainDictionaryOnly: false,
	typingReplaces: true,
	selectWholeWord: true,
	smartParagraph: true,
	dragAndDrop: true,
	ctrlClickLinks: true,
	overtype: false,
	insertKeyOvertype: false,
	clickAndType: true,
	normalForLists: false,
	pasteWithin: "Keep Source Formatting",
	pasteBetween: "Keep Source Formatting",
	pasteConflict: "Use Destination Styles",
	pasteOther: "Merge Formatting",
	pastePictures: "In line with text",
	pasteKeepLists: true,
	insertKeyPaste: false,
	pasteButton: true,
	smartCutPaste: true,
	showBookmarks: false,
	fieldShading: "When selected",
};

const [accountName, setAccountName] = createSignal(GUEST);
const [ownOptions, changeOptions] = createSignal<DeviceOptions>(USUAL_OPTIONS);

/** The options as the user set them. */
export { changeOptions, ownOptions };

/** A name without what cannot be seen in it or round it. */
export function plainName(name: string): string {
	return name.replace(/\p{Cc}/gu, "").trim();
}

/** Takes the name that Openware gives for the signed-in person, or none where nobody is. */
export function takeAccountName(name: string | undefined): void {
	setAccountName(plainName(name ?? "").slice(0, LONGEST_NAME) || GUEST);
}

/** Options with the name and the initials that are in use where none are set. */
export function filledOptions(options: DeviceOptions): DeviceOptions {
	const name = options.userName || accountName();
	return { ...options, userName: name, initials: options.initials || initialsOf(name) };
}

/** The value that an option has now. */
export function option<Name extends keyof DeviceOptions>(name: Name): DeviceOptions[Name] {
	const own = ownOptions();
	const isNaming = name === "userName" || name === "initials";
	return (isNaming ? filledOptions(own) : own)[name];
}

/** The name that new documents, comments and tracked changes are written under. */
export function userName(): string {
	return option("userName");
}

/** The initials that new comments are written under. */
export function initials(): string {
	return option("initials");
}

/** The names of the options that are on or off. */
export type SwitchName = {
	[Name in keyof PressOptions]: PressOptions[Name] extends boolean ? Name : never;
}[keyof PressOptions];
