/** The names of the built-in styles, those of a numbered family once without their numbers. */
const NAMES = [
	"Normal",
	"No Spacing",
	"Heading",
	"Title",
	"Subtitle",
	"Subtle Emphasis",
	"Emphasis",
	"Intense Emphasis",
	"Strong",
	"Quote",
	"Intense Quote",
	"Subtle Reference",
	"Intense Reference",
	"Book Title",
	"List Paragraph",
	"List",
	"List Bullet",
	"List Number",
	"List Continue",
	"Body Text",
	"Body Text Indent",
	"Body Text First Indent",
	"Header",
	"Footer",
	"Page Number",
	"Line Number",
	"Footnote Text",
	"Footnote Reference",
	"Endnote Text",
	"Endnote Reference",
	"Comment Text",
	"Comment Subject",
	"Comment Reference",
	"Balloon Text",
	"TOC",
	"TOC Heading",
	"Table of Figures",
	"Table of Authorities",
	"TOA Heading",
	"Bibliography",
	"Index",
	"Index Heading",
	"Envelope Address",
	"Envelope Return",
	"Date",
	"Salutation",
	"Closing",
	"Signature",
	"Caption",
	"Hyperlink",
	"Followed Hyperlink",
	"Placeholder Text",
	"Block Text",
	"Normal Indent",
	"Normal (Web)",
	"Plain Text",
	"Default Paragraph Font",
] as const;

/** A built-in style's name, and its number in its family if it has one. */
interface BuiltInName {
	readonly base: (typeof NAMES)[number];
	readonly number: string | undefined;
}

/** The parts of a built-in style's name, or undefined for the name of the user's own style. */
export function builtInName(name: string): BuiltInName | undefined {
	const [, start = name, number] = /^(.+) ([1-9])$/.exec(name) ?? [];
	const base = NAMES.find((each) => each === start);
	return base === undefined ? undefined : { base, number };
}
