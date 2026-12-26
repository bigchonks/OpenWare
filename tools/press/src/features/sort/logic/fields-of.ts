/** The fields of a paragraph's text, without the spaces around them. Without a separator it is all one field. */
export function fieldsOf(text: string, separator: string): string[] {
	const fields = separator === "" ? [text] : text.split(separator);
	return fields.map((field) => field.trim());
}
