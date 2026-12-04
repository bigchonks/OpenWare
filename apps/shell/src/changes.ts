import type { VersionChanges } from "@openware/platform/manifest";

/** One labelled list of a version's changes. */
export interface ChangeGroup {
	label: "New" | "Fixed";
	items: string[];
}

/** A version's changes as the lists that have something in them, New before Fixed. */
export function changeGroups(changes: VersionChanges): ChangeGroup[] {
	const groups: ChangeGroup[] = [
		{ label: "New", items: changes.added },
		{ label: "Fixed", items: changes.fixed },
	];
	return groups.filter((group) => group.items.length > 0);
}

/** How many changes a version lists, in words: "3 changes". */
export function changeCount(changes: VersionChanges): string {
	const count = changes.added.length + changes.fixed.length;
	return count === 1 ? "1 change" : `${count} changes`;
}
