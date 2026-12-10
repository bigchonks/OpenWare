/** The name of the document `name` without its .pdf extension. */
export function baseName(name: string): string {
	return name.replace(/\.pdf$/i, "");
}
