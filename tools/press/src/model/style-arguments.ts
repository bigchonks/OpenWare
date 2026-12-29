import type { PressTabStop } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { choice, optionalFlag, optionalSettings, optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { editedStops } from "./edited-stops.ts";
import type { GivenFormat } from "./style-format.ts";
import { stopsGiven } from "./tab-arguments.ts";

export const LINKED = "Linked (paragraph and character)";

export const STYLE_TYPES = ["Paragraph", "Character", LINKED] as const;

export type StyleType = (typeof STYLE_TYPES)[number];

export const NEW_DOCUMENTS = "New documents";

/** The documents that a style is made or changed for. */
export const STYLE_SCOPES = ["Only in this document", NEW_DOCUMENTS] as const;

export type StyleScope = (typeof STYLE_SCOPES)[number];

/** What a style is based on that is based on none. */
export const NO_STYLE = "(no style)";

/** What is given of a style's settings, undefined for what is left out. */
export interface GivenStyle extends GivenFormat {
	readonly name?: string | undefined;
	readonly basedOn?: string | undefined;
	readonly next?: string | undefined;
	readonly numbering?: string | undefined;
	readonly addToGallery?: boolean | undefined;
	readonly autoUpdate?: boolean | undefined;
}

const NAMES: ReadonlySet<string> = new Set([
	...["name", "basedOn", "next", "font", "paragraph", "tabs", "borders", "numbering"],
	...["addToGallery", "autoUpdate", "scope"],
]);

/** The name of a list that an argument holds, by itself or as the style of paragraph.bullets. */
function listGiven(args: Arguments): string | undefined {
	const { numbering } = args;
	if (typeof numbering !== "object") return optionalText(args, "numbering");
	return optionalText(optionalSettings(args, "numbering") ?? {}, "style");
}

function tabsGiven({ tabs }: Arguments): PressTabStop[] | undefined {
	return tabs === undefined ? undefined : editedStops([], { clear: [], stops: stopsGiven(tabs) });
}

function formatGiven(args: Arguments): GivenFormat {
	const [font, paragraph, borders] = ["font", "paragraph", "borders"].map((name) =>
		optionalSettings(args, name),
	);
	return { font, paragraph, borders, tabs: tabsGiven(args) };
}

/** The settings of a style that arguments give. Throws a problem for one of the wrong kind. */
export function givenStyle(args: Arguments): GivenStyle {
	const [name, basedOn, next] = ["name", "basedOn", "next"].map((each) => optionalText(args, each));
	return {
		...{ name, basedOn, next },
		...formatGiven(args),
		numbering: listGiven(args),
		addToGallery: optionalFlag(args, "addToGallery"),
		autoUpdate: optionalFlag(args, "autoUpdate"),
	};
}

/** The settings that arguments change of a style that there is. Throws a problem for one that such a style does not have. */
export function givenChanges(args: Arguments): GivenStyle {
	const unknown = Object.keys(args).find((name) => !NAMES.has(name));
	if (unknown !== undefined) throw new Error(t("problem.no-style-setting", { name: unknown }));
	return givenStyle(args);
}

export function styleType(args: Arguments): StyleType {
	return choice(args, "type", { choices: STYLE_TYPES, usual: LINKED });
}

export function styleScope(args: Arguments): StyleScope {
	return choice(args, "scope", { choices: STYLE_SCOPES, usual: "Only in this document" });
}
