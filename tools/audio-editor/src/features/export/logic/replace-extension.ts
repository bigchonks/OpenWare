/** `name` with the extension `.from` changed to `.to`; a name without `.from` keeps its own. */
export function replaceExtension(name: string, from: string, to: string): string {
	if (!name.toLowerCase().endsWith(`.${from.toLowerCase()}`)) return name;
	return `${name.slice(0, name.length - from.length)}${to}`;
}
