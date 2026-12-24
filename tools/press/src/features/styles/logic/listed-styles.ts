/** What a list of styles goes by. */
interface Style {
	readonly name: string;
	readonly type: string;
	readonly link: string | undefined;
	readonly priority: number;
	readonly shown: "always" | "once used" | "never";
}

/** The heading before one that lists show only once that is used, or undefined for any other style. */
function headingAbove(name: string): string | undefined {
	const [, level] = /^Heading ([3-9])$/.exec(name) ?? [];
	return level === undefined ? undefined : `Heading ${Number(level) - 1}`;
}

function isListed({ name, type, link, shown }: Style, used: ReadonlySet<string>): boolean {
	const isTwin = type === "character" && link !== undefined;
	if (isTwin || shown === "never") return false;
	const above = headingAbove(name);
	if (above !== undefined) return used.has(above) || used.has(name);
	return shown === "always" || used.has(name);
}

/** The styles that lists show in their recommended order, `used` being the names of those in use. */
export function listedStyles<Listed extends Style>(
	styles: readonly Listed[],
	used: ReadonlySet<string>,
): Listed[] {
	const byName = (one: Style, other: Style) =>
		one.name.localeCompare(other.name, "en", { numeric: true });
	return styles
		.filter((style) => isListed(style, used))
		.sort((one, other) => one.priority - other.priority || byName(one, other));
}
