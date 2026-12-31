import type { JsonValue, OtherPerson } from "@openware/tool-sdk";
import type { HeadlessPlatform, SlidesOther } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { currentSlide, documentPackage, placeNow, slides } from "../../model/document.ts";
import { placeIn } from "../../model/keep-place.ts";
import { everyObject } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import type { OfficePackage } from "../../model/package.ts";
import type { Place, TextSelection } from "../../model/place.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import type { CellPosition } from "../../model/table.ts";
import { readPlace, toldPlace } from "../../model/told-place.ts";

/** A person whose place is followed through the changes since they told of it. */
interface Followed {
	readonly person: OtherPerson;
	/** The place as they told it, to tell a new one from one told again. */
	readonly told: string;
	place: Place | undefined;
	/** The presentation that the place is in. */
	pack: OfficePackage | null;
}

/** Another person on a slide. */
export interface Other {
	readonly id: string;
	readonly name: string;
	readonly colour: string;
	readonly slide: DrawnSlide;
	/** The objects they have selected, none while they edit text. */
	readonly objects: readonly DrawnObject[];
	/** The object whose text they edit, and what is selected of it. */
	readonly editing: DrawnObject | null;
	readonly text: TextSelection | null;
	readonly cell: CellPosition | null;
}

/** The longest place that Openware takes, as JSON. */
const LONGEST_PLACE = 4_000;

const [followed, setFollowed] = createSignal<readonly Followed[]>([]);

let session: HeadlessPlatform["session"] | undefined;
let stop: (() => void) | undefined;

function follow(person: OtherPerson): Followed {
	const told = JSON.stringify(person.place);
	const known = followed().find((each) => each.person.id === person.id && each.told === told);
	// A place told before has moved with what changed since.
	if (known !== undefined) return known;
	return { person, told, place: readPlace(person.place), pack: documentPackage() };
}

/** Shows the others in the session that `platform` keeps where this person is, and this person where they are. */
export function meetOthers(platform: HeadlessPlatform): void {
	leavePeople();
	session = platform.session;
	stop = session.onPeople((people) => setFollowed(people.map(follow)));
	showOwnPlace();
}

/** Shows nobody from now on, as a session without a platform does. */
export function leavePeople(): void {
	stop?.();
	stop = undefined;
	session = undefined;
	setFollowed([]);
}

/** Tells the others where this person is now. */
export function showOwnPlace(): void {
	if (session === undefined) return;
	const place = toldPlace(placeNow());
	const isLong = JSON.stringify(place).length > LONGEST_PLACE;
	session.showPlace((isLong && place ? { ...place, objects: [] } : place) as JsonValue);
}

/** The place of a person in the presentation as it is now. One on a slide that is not in it, as one deleted, stays as it is. */
function placeOf(each: Followed): Place | undefined {
	const [from, to] = [each.pack, documentPackage()];
	if (from === to || each.place === undefined || to === null) return each.place;
	const { current } = each.place.slides;
	const isIn = (pack: OfficePackage | null) => current !== null && pack?.parts.has(current);
	if (from !== null && isIn(from) && isIn(to)) each.place = placeIn(each.place, from, to);
	each.pack = to;
	return each.place;
}

/** The other people on the slides of the presentation. */
export function others(): Other[] {
	return followed().flatMap((each) => {
		const place = placeOf(each);
		const slide = slides().find(({ path }) => path === place?.slides.current);
		if (place === undefined || slide === undefined) return [];
		const { names, text, cells } = place.objects;
		const chosen = everyObject(slide.objects).filter(({ name }) => names.has(name));
		const [edited] = text === null ? [] : chosen;
		const { id, name, colour } = each.person;
		return [
			{
				...{ id, name, colour, slide },
				objects: edited === undefined ? chosen : [],
				editing: edited ?? null,
				text: edited === undefined ? null : text,
				cell: (edited?.table && cells?.cursor) ?? null,
			},
		];
	});
}

/** The other people on the current slide. */
export function othersHere(): Other[] {
	return others().filter(({ slide }) => slide === currentSlide());
}

/** The other people as the state of the session has them. */
export function othersState(): SlidesOther[] {
	const known = new Map(others().map((other) => [other.id, other]));
	return followed().map(({ person: { id, name, colour } }) => {
		const other = known.get(id);
		if (other === undefined)
			return { name, colour, slide: null, objects: [], editing: null, text: null };
		const { slide, objects, editing, text } = other;
		return {
			...{ name, colour },
			slide: slides().indexOf(slide) + 1,
			objects: objects.map((object) => object.name),
			editing: editing?.name ?? null,
			text: text && { start: text.start, end: text.end },
		};
	});
}
