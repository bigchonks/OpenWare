import { optionalText } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { changeSlides, documentPackage, fileSize, slides } from "../../model/document.ts";
import {
	type DocumentProperties,
	documentProperties,
	withDocumentProperties,
} from "../../model/document-properties.ts";
import type { OfficePackage } from "../../model/package.ts";
import { slideCounts, textCounts } from "../../model/statistics.ts";
import { describingText } from "../../shared/describing-text.ts";
import { t } from "../../text.ts";

const KILOBYTE = 1024;
const MEGABYTE = 1024 ** 2;

export const propertiesDialog = commandDialog();

/** The package of the open presentation. Throws while none is open. */
function openPackage(): OfficePackage {
	const pack = documentPackage();
	if (pack === null) throw new Error(t("problem.nothing-open"));
	return pack;
}

/** The properties that the dialog shows as it opens, then after `typed` is typed into it. */
export function propertySettings(typed: Arguments = {}): DocumentProperties {
	const now = documentProperties(openPackage());
	const value = (name: keyof DocumentProperties): string => {
		const given = optionalText(typed, name);
		return given === undefined ? now[name] : describingText(given);
	};
	return {
		title: value("title"),
		subject: value("subject"),
		author: value("author"),
		tags: value("tags"),
		categories: value("categories"),
		comments: value("comments"),
	};
}

/** Sets the properties given. Those that are as they were make no change. */
function setProperties(args: Arguments): void {
	const before = openPackage();
	const pack = withDocumentProperties(before, propertySettings(args));
	if (pack !== before) changeSlides(pack);
}

/** What the dialog tells of the file the presentation was opened from or last saved as. */
function sizeText(): string {
	const size = fileSize();
	if (size === null) return t("properties.not-saved");
	if (size < MEGABYTE) return t("properties.size-kb", { size: Math.ceil(size / KILOBYTE) });
	return t("properties.size-mb", { size: (size / MEGABYTE).toFixed(1) });
}

/** What the dialog's Statistics reads: the counts of the presentation as it is now, then the size of its file. */
export function statisticsTexts(): readonly string[] {
	const counts = slideCounts(slides());
	const { words, paragraphs } = textCounts(slides());
	const text = t("properties.counts", {
		slides: t("properties.slides", { count: counts.slides }),
		hidden: t("properties.hidden-slides", { count: counts.hiddenSlides }),
		notes: t("properties.slides-with-notes", { count: counts.notes }),
		words: t("properties.words", { count: words }),
		paragraphs: t("properties.paragraphs", { count: paragraphs }),
	});
	return [text, sizeText()];
}

export const commands: Commands = {
	"file.properties": {
		run: setProperties,
		disabled: () => documentPackage() === null,
		dialog: (typed) => ({ ...propertySettings(typed) }),
	},
};
