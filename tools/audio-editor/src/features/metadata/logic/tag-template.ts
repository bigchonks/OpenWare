/** The characters XML attribute values escape, and their entities. */
const ENTITIES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
};

const escaped = (text: string) => text.replace(/[&<>"]/g, (char) => ENTITIES[char] ?? char);

/** The tags as a template file, the XML the desktop editor's Save writes: one tag element per tag. */
export function tagTemplate(tags: readonly (readonly [string, string])[]): string {
	const lines = tags.map(
		([name, value]) => `\t<tag name="${escaped(name)}" value="${escaped(value)}"/>`,
	);
	return `<tags>\n${lines.join("\n")}\n</tags>\n`;
}
