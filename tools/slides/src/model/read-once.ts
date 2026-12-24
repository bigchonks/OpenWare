import type { XmlElement } from "./xml.ts";

/** What was read from a part, and the other things it was read from. */
interface Reading {
	readonly from: readonly unknown[];
	readonly value: unknown;
}

const readings = new WeakMap<XmlElement, Map<string, Reading>>();

/**
 * What `read` makes of the part at `path`, kept until its root or one of the other things it is
 * read from changes. So an edit reads again, and the interface draws again, only what it touched.
 */
export function readOnce<Value>(
	{ path, root }: { path: string; root: XmlElement },
	from: readonly unknown[],
	read: () => Value,
): Value {
	const known = readings.get(root) ?? new Map<string, Reading>();
	readings.set(root, known);
	const last = known.get(path);
	if (last?.from.length === from.length && last.from.every((each, at) => each === from[at])) {
		return last.value as Value;
	}
	const value = read();
	known.set(path, { from, value });
	return value;
}
