import type { OtherPerson } from "@openware/tool-sdk";
import type { HeadlessPlatform, PressOther } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { carrySelection } from "../../model/carry-selection.ts";
import { currentDocument, selection } from "../../model/document.ts";
import {
	cellAreas,
	cursorArea,
	type ObjectArea,
	objectAreas,
	type PageArea,
	selectedAreas,
} from "../../model/hit-test.ts";
import type { Layout } from "../../model/layout.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { cursorPlace, rangeOf, type Selection } from "../../model/selection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { readSelection, toldSelection } from "../../model/told-selection.ts";

/** A person whose selection is carried through the changes since they told of it. */
interface Followed {
	readonly person: OtherPerson;
	/** The selection as they told it, to tell a new one from one told again. */
	readonly told: string;
	selected: Selection | undefined;
	/** The document that the selection is in. */
	document: OpenDocument;
}

/** What another person has selected, as it is drawn on a page. */
export interface OtherOnPage {
	readonly name: string;
	readonly colour: string;
	readonly text: readonly PageArea[];
	readonly objects: readonly ObjectArea[];
	readonly cursor: PageArea | undefined;
}

/** The longest place that Openware takes, as JSON. */
const LONGEST_PLACE = 4_000;

const [followed, setFollowed] = createSignal<readonly Followed[]>([]);

let session: HeadlessPlatform["session"] | undefined;
let stop: (() => void) | undefined;

function follow(person: OtherPerson): Followed {
	const told = JSON.stringify(person.place);
	const known = followed().find((each) => each.person.id === person.id && each.told === told);
	// What was told before has moved with what changed since.
	if (known !== undefined) return known;
	const document = currentDocument();
	return { person, told, selected: readSelection(document, person.place), document };
}

/** Shows the others in the session that `platform` keeps what this person has selected, and this person what they have. Without a platform it shows nobody. */
export function meetOthers(platform: HeadlessPlatform | undefined): void {
	stop?.();
	stop = undefined;
	session = platform?.session;
	setFollowed([]);
	stop = session?.onPeople((people) => setFollowed(people.map(follow)));
	showOwnPlace();
}

/** Tells the others what this person has selected now. */
export function showOwnPlace(): void {
	const place = toldSelection(selection());
	const isLong = JSON.stringify(place).length > LONGEST_PLACE;
	session?.showPlace(isLong ? null : place);
}

/** What a person has selected in the document as it is now. */
function selectedBy(each: Followed): Selection | undefined {
	const document = currentDocument();
	if (each.document !== document && each.selected !== undefined) {
		each.selected = carrySelection(each.document, document, each.selected);
	}
	each.document = document;
	return each.selected;
}

function areasOf(layout: Layout, selected: Selection) {
	if (selected.kind === "objects") {
		return { text: [], objects: objectAreas(layout, selected.names), cursor: undefined };
	}
	if (selected.kind === "cells") {
		return { text: cellAreas(layout, selected), objects: [], cursor: undefined };
	}
	const text = selectedAreas(layout, selected);
	return { text, objects: [], cursor: cursorArea(layout, selected) };
}

let last:
	| { layout: Layout; people: readonly Followed[]; others: readonly OtherOnPage[] }
	| undefined;

/** What the other people have selected, on every page. Every page asks, so it is worked out once for them all. */
function othersOnPages(): readonly OtherOnPage[] {
	const [layout, people] = [shownLayout(), followed()];
	if (last?.layout === layout && last.people === people) return last.others;
	const others = people.flatMap((each) => {
		const selected = selectedBy(each);
		const { name, colour } = each.person;
		return selected === undefined ? [] : [{ name, colour, ...areasOf(layout, selected) }];
	});
	last = { layout, people, others };
	return others;
}

/** What the other people have selected on a page. */
export function othersOnPage(page: number): OtherOnPage[] {
	const isHere = (area: PageArea) => area.page === page;
	return othersOnPages().map(({ text, objects, cursor, ...person }) => ({
		...person,
		text: text.filter(isHere),
		objects: objects.filter(isHere),
		cursor: cursor && isHere(cursor) ? cursor : undefined,
	}));
}

/** What the other people have selected, as the state of the session has it. */
export function othersState(): PressOther[] {
	return followed().map((each) => {
		const { name, colour } = each.person;
		const selected = selectedBy(each);
		const none = { name, colour, cursor: null, ranges: [], cells: [], objects: [] };
		if (selected === undefined) return none;
		if (selected.kind === "objects") return { ...none, objects: selected.names };
		const cursor = cursorPlace(selected) ?? null;
		if (selected.kind === "cells") return { ...none, cursor, cells: selected.cells };
		return { ...none, cursor, ranges: [rangeOf(selected)] };
	});
}
