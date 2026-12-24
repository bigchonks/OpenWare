import { type Box, type PlacedBox, stackBoxes } from "./flow.ts";
import type { Note } from "./notes.ts";

/** A note with the lines and rows of its text, or with those that one column holds. */
export interface NoteBoxes<Held extends Box | PlacedBox = Box> {
	readonly note: Note;
	readonly boxes: readonly Held[];
}

/** The room above notes for the line that parts them from the text, in points. */
export const RULE_ROOM = 12;

/** The width of that line, unless it stands above the rest of a note from the page before. */
const RULE_WIDTH = 144;

/** The line above notes, as wide as told and in the middle of its room. */
export interface NoteRule {
	readonly top: number;
	readonly width: number;
}

/** The line above notes that start `top` below the start of a column `width` wide. */
export function noteRule(top: number, width: number): NoteRule {
	return { top: top + RULE_ROOM / 2, width: Math.min(RULE_WIDTH, width) };
}

function heightOf({ before, height, after }: Box): number {
	return before + height + after;
}

/** How many boxes from the first on fit in a height. */
function countFitting(boxes: readonly Box[], room: number): number {
	let left = room + 0.01;
	const over = boxes.findIndex((box) => {
		left -= heightOf(box);
		return left < 0;
	});
	return over < 0 ? boxes.length : over;
}

/** The footnotes at the foot of one column of a page. */
export class NoteFoot {
	/** Whether it starts with the rest of the notes of the column before. */
	readonly continues: boolean;
	/** The height that the notes and the line above them take. */
	height = 0;
	private readonly notes: NoteBoxes[] = [];

	constructor(continues: boolean) {
		this.continues = continues;
	}

	/** The height that some notes would add. */
	growthOf(notes: readonly NoteBoxes[]): number {
		const boxes = notes.flatMap((each) => each.boxes);
		if (boxes.length === 0) return 0;
		const rule = this.notes.length === 0 ? RULE_ROOM : 0;
		return rule + boxes.reduce((sum, box) => sum + heightOf(box), 0);
	}

	/** Adds as much of some notes as fits in `room` besides what it holds, and returns the rest. */
	add(notes: readonly NoteBoxes[], room: number): NoteBoxes[] {
		const rest: NoteBoxes[] = [];
		for (const each of notes) {
			const rule = this.notes.length === 0 ? RULE_ROOM : 0;
			const left = room - this.height - rule;
			const count = rest.length > 0 ? 0 : countFitting(each.boxes, left);
			this.hold({ note: each.note, boxes: each.boxes.slice(0, count) });
			if (count < each.boxes.length) rest.push({ ...each, boxes: each.boxes.slice(count) });
		}
		return rest;
	}

	/** Adds as much of some notes as fits in `room`, one line of them at least, and returns the rest. */
	addSome(notes: readonly NoteBoxes[], room: number): NoteBoxes[] {
		const [first, ...others] = this.add(notes, room);
		if (first === undefined || this.notes.length > 0) return first ? [first, ...others] : [];
		this.hold({ ...first, boxes: first.boxes.slice(0, 1) });
		const boxes = first.boxes.slice(1);
		return boxes.length === 0 ? others : [{ ...first, boxes }, ...others];
	}

	private hold(note: NoteBoxes): void {
		if (note.boxes.length === 0) return;
		this.height += this.growthOf([note]);
		this.notes.push(note);
	}

	/** The line above the notes, `top` being where that starts and `width` the column's. */
	rule(top: number, width: number): NoteRule[] {
		if (this.notes.length === 0) return [];
		const rule = noteRule(top, width);
		return [this.continues ? { ...rule, width } : rule];
	}

	/** The notes with their boxes where they stand once the line above them starts at `top`. */
	placed(top: number): NoteBoxes<PlacedBox>[] {
		const stacked = stackBoxes(this.notes.flatMap(({ boxes }) => boxes));
		let from = 0;
		return this.notes.map(({ note, boxes }) => {
			const own = stacked.slice(from, from + boxes.length);
			from += boxes.length;
			return { note, boxes: own.map((each) => ({ ...each, top: top + RULE_ROOM + each.top })) };
		});
	}
}
