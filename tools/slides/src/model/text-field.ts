import { DATE_FORMAT_COUNT, DATE_LANGUAGES, dateLanguage, dateText } from "./date-text.ts";
import {
	childElements,
	element,
	elementsNamed,
	findChild,
	replaceElements,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The ids that Office Open XML wants fields to have. Those of a kind may share theirs. */
const NUMBER_ID = "{7F0C2B5E-3D1A-4E8B-9C6F-2A4D8E1B5C70}";
const DATE_ID = "{3B8E5D14-6C2F-4A97-8D0B-51F7C9E2A6D3}";

/** What the text of a slide number field is in a file. Whatever shows it puts the slide's number in its place. */
const NUMBER_SIGN = "‹#›";

/** The types of the date fields that name none of the formats by its position. They show the first. */
const PLAIN_DATES: ReadonlySet<string> = new Set(["datetime", "datetimeFigureOut"]);

/** A field that shows the number of its slide or page, with `format` as its a:rPr. */
export function numberField(format: XmlElement = element("a:rPr")): XmlElement {
	const content = element("a:t", {}, [NUMBER_SIGN]);
	return element("a:fld", { id: NUMBER_ID, type: "slidenum" }, [format, content]);
}

/** A field that shows the current date in the format at a position from 1, in the language with the tag `language`. */
export function dateField(
	{ format, language }: { readonly format: number; readonly language: string },
	now: Date,
	properties: XmlElement = element("a:rPr"),
): XmlElement {
	return element("a:fld", { id: DATE_ID, type: `datetime${format}` }, [
		withAttribute(properties, "lang", language),
		element("a:t", {}, [dateText(now, format, language)]),
	]);
}

/** The position from 1 of the format that a date field of a type shows, or undefined for any other field. */
function formatOf(type: string): number | undefined {
	if (PLAIN_DATES.has(type)) return 1;
	const format = Number(/^datetime(\d{1,2})$/.exec(type)?.[1]);
	return format >= 1 && format <= DATE_FORMAT_COUNT ? format : undefined;
}

/** The tag of the language that a field's text is in, or that of the browser's where it names none that is known. */
function languageOf(field: XmlElement): string {
	const usual = DATE_LANGUAGES[dateLanguage(navigator.language)];
	const own = findChild(field, "a:rPr")?.attributes.lang ?? usual;
	try {
		return Intl.DateTimeFormat.supportedLocalesOf(own)[0] ?? usual;
	} catch {
		// The file has a tag that is none.
		return usual;
	}
}

/** A date field with its text as it is at `now`; any other field as it is. */
function atDate(field: XmlElement, now: Date): XmlElement {
	const format = formatOf(field.attributes.type ?? "");
	if (format === undefined) return field;
	const others = childElements(field).filter(({ name }) => name !== "a:t");
	const text = dateText(now, format, languageOf(field));
	return withChildren(field, [...others, element("a:t", {}, [text])]);
}

/** An element with the date fields inside it showing the date that is now. */
export function withCurrentDates(root: XmlElement): XmlElement {
	const now = new Date();
	const fields = elementsNamed(root, "a:fld");
	return replaceElements(root, new Map(fields.map((field) => [field, atDate(field, now)])));
}
