/** The Vorbis comment field of each tag whose name differs from it. */
const FIELDS: Record<string, string> = { YEAR: "DATE", COMMENTS: "COMMENT" };

/** The tags as Vorbis comments, such as ARTIST=Name, leaving out those without a value. */
export function commentList(tags: readonly (readonly [string, string])[]): string[] {
	return tags
		.filter(([, value]) => value !== "")
		.map(([name, value]) => `${FIELDS[name] ?? name}=${value}`);
}
