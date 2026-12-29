import { findStyle } from "./apply-style.ts";
import { withStyleChanged } from "./change-style.ts";
import type { Arguments } from "./command.ts";
import { changedStyle, entryOf, holdStyle, styleSettings } from "./held-style.ts";
import { isLibraryList, NO_LIST } from "./list-names.ts";
import { withNewStyle } from "./new-style.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { NO_FORMAT } from "./own-format.ts";
import type { OfficePackage } from "./package.ts";
import { givenStyle, NO_STYLE, styleType } from "./style-arguments.ts";
import { basesOf } from "./style-bases.ts";
import { argumentsOf } from "./style-format.ts";

/** The settings of styles for new documents, by the names of the styles. */
type KeptStyles = readonly (readonly [name: string, settings: Arguments])[];

/** A style's settings as another document can take them: a list of this document's own stays here. */
function settingsToKeep(document: OpenDocument, id: string): Arguments {
	const { name, type, basedOn, next, numbering, ...shown } = styleSettings(document, id);
	const { addToGallery, autoUpdate } = shown;
	const isShared = numbering === NO_LIST || isLibraryList(numbering);
	return {
		...{ name, type, basedOn, next: next || undefined },
		...argumentsOf({ ...shown, numbering }),
		...{ numbering: isShared ? numbering : undefined, addToGallery, autoUpdate },
	};
}

/** What new documents keep for a style of a document to look there as it does here: its settings and those of the user's styles that it is based on. */
export function stylesToKeep(document: OpenDocument, id: string): Arguments {
	const { entries } = document.looks.styles;
	const needed = [...basesOf(entries, id)].filter(
		(each) => each === id || entryOf(document, each).isCustom,
	);
	const kept = needed.map((each) => [entryOf(document, each).name, settingsToKeep(document, each)]);
	return Object.fromEntries(kept);
}

/** The settings of styles that a kept file holds, without what is none. */
function readKept(kept: Arguments): KeptStyles {
	return Object.entries(kept).flatMap(([name, settings]) =>
		typeof settings === "object" && settings !== null ? [[name, { ...settings }] as const] : [],
	);
}

/** The package that a step makes of a document's, or that one where what is kept for the step is no longer any good. */
function attempted(
	pack: OfficePackage,
	step: (document: OpenDocument) => OfficePackage,
): OfficePackage {
	try {
		return step(openDocument(pack));
	} catch {
		return pack;
	}
}

/** The document with a style that it has none of yet, still without its settings. */
function withStyleThere(document: OpenDocument, name: string, settings: Arguments): OfficePackage {
	const known = findStyle(document, name);
	if (known !== undefined) return holdStyle(document, known).pack;
	const source = { base: undefined, format: NO_FORMAT };
	return withNewStyle(document, styleType(settings), { name }, source).pack;
}

function withSettings(document: OpenDocument, name: string, settings: Arguments): OfficePackage {
	const { basedOn, next, ...given } = givenStyle(settings);
	const isThere = (each: string | undefined) =>
		each === NO_STYLE || (each !== undefined && findStyle(document, each) !== undefined);
	const { pack, id } = holdStyle(document, changedStyle(document, name));
	return withStyleChanged(openDocument(pack), id, {
		...given,
		basedOn: isThere(basedOn) ? basedOn : undefined,
		next: isThere(next) ? next : undefined,
	});
}

/** A new document's package with the styles kept for it. All of them are there before one names another. */
export function withKeptStyles(document: OpenDocument, kept: Arguments): OfficePackage {
	const styles = readKept(kept);
	const steps = [withStyleThere, withSettings].flatMap((step) =>
		styles.map(
			([name, settings]) =>
				(each: OpenDocument) =>
					step(each, name, settings),
		),
	);
	return steps.reduce(attempted, document.pack);
}
