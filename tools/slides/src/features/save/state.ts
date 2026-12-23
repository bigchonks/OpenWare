import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { choice, optionalText } from "../../model/arguments.ts";
import type { Arguments } from "../../model/command.ts";
import { documentName, documentPackage, markSaved } from "../../model/document.ts";
import {
	contentTypeOf,
	type OfficePackage,
	withContentType,
	writePackage,
} from "../../model/package.ts";
import { mainPart } from "../../model/presentation.ts";
import { t } from "../../text.ts";

/** The types a presentation is saved as, each with its main part's content type. */
const MAIN_TYPES = {
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml",
	potx: "application/vnd.openxmlformats-officedocument.presentationml.template.main+xml",
	ppsx: "application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml",
} as const;

type Format = keyof typeof MAIN_TYPES;

const FORMATS: readonly Format[] = ["pptx", "potx", "ppsx"];
const EXTENSION = /\.(pptx|potx|ppsx)$/i;

/** Characters that no file name may hold on every system. */
const NOT_IN_NAMES = /[\\/:*?"<>|]/;

/** The type the presentation was opened or last saved as. */
function currentFormat(pack: OfficePackage): Format {
	const type = contentTypeOf(pack, mainPart(pack));
	return FORMATS.find((format) => MAIN_TYPES[format] === type) ?? "pptx";
}

function fileName(given: string | undefined, format: Format): string {
	const name = given ?? documentName().replace(EXTENSION, "");
	if (name.trim() === "" || NOT_IN_NAMES.test(name)) throw new Error(t("problem.file-name"));
	return `${name}.${format}`;
}

/** Writes the presentation under its name and type, or the ones `options` give, which it keeps from then on. */
export function savePresentation(options: Arguments): HeadlessFile {
	const pack = documentPackage();
	if (pack === null) throw new Error(t("problem.nothing-open"));
	const usual = currentFormat(pack);
	const format = choice(options, "format", { choices: FORMATS, usual });
	const name = fileName(optionalText(options, "name"), format);
	const typed = format === usual ? pack : withContentType(pack, mainPart(pack), MAIN_TYPES[format]);
	const bytes = writePackage(typed);
	markSaved(name, typed);
	return { name, bytes };
}
