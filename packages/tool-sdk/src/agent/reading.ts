// The open document as an agent reads it: a line for each part, as the app's own `read` words them.

import type { DocumentPart, DocumentText } from "../headless/index.ts";

/** The most text one reading holds. */
const MOST_READ = 12_000;
/** The most that is told of what a change left. */
const MOST_CHANGED = 4_000;
/** The most of one part: the rest is counted. */
const MOST_PART = 2_000;

/** The parts as they were given last, which tells what changed since. */
let last: readonly DocumentPart[] = [];

/** Forgets what was read, as when another document opens. */
export function forgetReading(): void {
	last = [];
}

function line({ name, text }: DocumentPart): string {
	const more = text.length - MOST_PART;
	return `${name}: ${more > 0 ? `${text.slice(0, MOST_PART)}... (${more} characters more)` : text}`;
}

/** The lines of `parts` from the one at `from` that fit in `most`, one at the least, and where they end. */
function fitting(parts: readonly DocumentPart[], from: number, to: number, most: number) {
	const lines: string[] = [];
	let length = 0;
	for (const part of parts.slice(from, to)) {
		const text = line(part);
		if (lines.length > 0 && length + text.length > most) break;
		lines.push(text);
		length += text.length + 1;
	}
	return { lines, end: from + lines.length };
}

/** The document from its part `from`, counted from 1, as far as one reading goes. */
export function reading({ about, parts }: DocumentText, from = 1): string {
	last = parts;
	const start = Math.max(0, Math.min(Math.floor(from) - 1, parts.length));
	const { lines, end } = fitting(parts, start, parts.length, MOST_READ);
	const before = start > 0 ? [`(${start} before this)`] : [];
	const left = parts.length - end;
	const after = left > 0 ? [`(${left} more: read from ${end + 1})`] : [];
	return [about, ...before, ...lines, ...after].join("\n");
}

/** What is different since the last reading, which a caller then knows the whole of. */
export function changes({ about, parts }: DocumentText): string {
	const before = last;
	last = parts;
	const shorter = Math.min(before.length, parts.length);
	let start = 0;
	while (start < shorter && before[start]?.text === parts[start]?.text) start += 1;
	let same = 0;
	while (same < shorter - start && before.at(-1 - same)?.text === parts.at(-1 - same)?.text)
		same += 1;
	const end = parts.length - same;
	const gone = before.length - same - start;
	if (start === end && gone === 0) return `${about}\nThe text and its formatting are as before.`;
	const { lines, end: told } = fitting(parts, start, end, MOST_CHANGED);
	const facts = [
		...(start === end
			? [`${gone} removed after ${parts[start - 1]?.name ?? "the start"}.`]
			: ["Now:"]),
		...lines,
		...(told < end ? [`(${end - told} more changed: read from ${told + 1})`] : []),
		...(same > 0 && before.length !== parts.length
			? [`What followed is the same, from ${parts[end]?.name} on.`]
			: []),
	];
	return [about, ...facts].join("\n");
}
