import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, onCleanup } from "solid-js";
import {
	choice,
	finiteNumber,
	offsetNumber,
	optionalText,
	textList,
	wholeNumber,
} from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	currentPosition,
	currentSlide,
	type SelectMode,
	selectAllSlides,
	selectSlide,
	stepSlide,
} from "../../model/document.ts";
import {
	editedObject,
	findObject,
	selectedObjects,
	selectObjects,
	selectText,
} from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { plainText } from "../../model/text.ts";
import { typeText } from "../../model/type-text.ts";
import { t } from "../../text.ts";
import { holdsSelection } from "./logic/holds-selection.ts";
import { objectsInside } from "./logic/objects-inside.ts";
import { toggleNames } from "./logic/toggle-names.ts";

const SLIDE_MODES: readonly SelectMode[] = ["single", "toggle", "range"];
const OBJECT_MODES = ["single", "toggle"] as const;

type ObjectMode = (typeof OBJECT_MODES)[number];

function objectMode(args: Arguments): ObjectMode {
	return choice(args, "mode", { choices: OBJECT_MODES, usual: "single" });
}

/** The object of the current slide named `name`. Throws when there is none. */
function objectNamed(name: string): DrawnObject {
	const object = findObject(name);
	if (object !== undefined) return object;
	throw new Error(t("problem.no-object", { name, number: currentPosition() ?? 0 }));
}

function select(names: readonly string[], mode: ObjectMode): void {
	const selected = selectedObjects().map((object) => object.name);
	selectObjects(mode === "single" ? names : toggleNames(selected, names));
}

/** The objects a person can pick on the slide, back to front: hidden ones are not drawn. */
function shownObjects(): DrawnObject[] {
	return (currentSlide()?.objects ?? []).filter((object) => !object.hidden);
}

/** Selects the object after the selected ones in drawing order, or the one before them, going round at the ends. */
function selectNeighbour(direction: "next" | "previous"): void {
	const objects = shownObjects();
	const selected = new Set(selectedObjects().map((object) => object.name));
	const holds = (object: DrawnObject) => holdsSelection(object, selected);
	const neighbour =
		direction === "next"
			? (objects[objects.findLastIndex(holds) + 1] ?? objects[0])
			: objects.at(Math.max(objects.findIndex(holds), 0) - 1);
	if (neighbour !== undefined) selectObjects([neighbour.name]);
}

/** The number of characters in an object's text. Throws when it cannot hold text. */
function textLength({ name, text }: DrawnObject): number {
	if (text === null) throw new Error(t("problem.cannot-hold-text", { name }));
	return plainText(text).length;
}

/** The offset an argument holds. Throws when the object holds fewer characters. */
function offsetIn(object: DrawnObject, args: Arguments, name: string): number {
	const count = textLength(object);
	const offset = offsetNumber(args, name);
	if (offset <= count) return offset;
	throw new Error(t("problem.text-length", { name: object.name, count }));
}

function onlySelected(): DrawnObject {
	const [object, ...others] = selectedObjects();
	if (object === undefined || others.length > 0) throw new Error(t("problem.select-one"));
	return object;
}

function editText(args: Arguments): void {
	const name = optionalText(args, "object");
	const object = name === undefined ? onlySelected() : objectNamed(name);
	const length = textLength(object);
	const isAtEnd = args.at === undefined || args.at === "end";
	const cursor = isAtEnd ? length : offsetIn(object, args, "at");
	selectText(object.name, { start: cursor, end: cursor });
}

/** The object whose text is being edited. Throws while none is. */
function editedNow(): DrawnObject {
	const object = editedObject();
	if (object === undefined) throw new Error(t("problem.no-cursor"));
	return object;
}

function selectCharacters(args: Arguments): void {
	const name = optionalText(args, "object");
	const object = name === undefined ? editedNow() : objectNamed(name);
	const start = offsetIn(object, args, "start");
	const end = offsetIn(object, args, "end");
	if (end < start) throw new Error(t("problem.text-range"));
	selectText(object.name, { start, end });
}

function selectAll(): void {
	const edited = editedObject();
	if (edited === undefined) selectObjects(shownObjects().map((object) => object.name));
	else selectText(edited.name, { start: 0, end: textLength(edited) });
}

function selectNone(): void {
	const edited = editedObject();
	selectObjects(edited === undefined ? [] : [edited.name]);
}

/** The session that the interface runs its commands through. */
export type Session = Pick<HeadlessSession, "run">;

/** Runs a command for the interface; the alert already shows any problem it met. */
export function runCommand(session: Session, command: string, args: Arguments = {}): void {
	session.run(command, args).catch(() => undefined);
}

type Events = GlobalEventHandlersEventMap;

/** Answers an event of an element, or of the page, for as long as the component calling this is shown. */
export function listen<Type extends keyof Events>(
	target: () => Pick<HTMLElement, "addEventListener" | "removeEventListener"> | undefined,
	type: Type,
	answer: (event: Events[Type]) => void,
): void {
	createEffect(() => {
		const element = target();
		if (element === undefined) return;
		element.addEventListener(type, answer);
		onCleanup(() => element.removeEventListener(type, answer));
	});
}

/** A command that acts on the current slide, and so is disabled while there is none. */
function onSlide(run: Command["run"]): Command {
	return { run, disabled: () => currentSlide() === undefined };
}

export const commands: Commands = {
	"slide.select": {
		run(args) {
			const position = wholeNumber(args, "slide");
			selectSlide(position, choice(args, "mode", { choices: SLIDE_MODES, usual: "single" }));
		},
	},
	"slide.select-all": onSlide(selectAllSlides),
	"slide.next": onSlide(() => stepSlide(1)),
	"slide.previous": onSlide(() => stepSlide(-1)),
	"object.select": onSlide((args) => {
		const mode = objectMode(args);
		const objects = textList(args, "objects").map(objectNamed);
		select(
			objects.map((object) => object.name),
			mode,
		);
	}),
	"select.area": onSlide((args) => {
		const mode = objectMode(args);
		const area = {
			left: finiteNumber(args, "left"),
			top: finiteNumber(args, "top"),
			width: finiteNumber(args, "width"),
			height: finiteNumber(args, "height"),
		};
		const inside = objectsInside(shownObjects(), area);
		select(
			inside.map((object) => object.name),
			mode,
		);
	}),
	"select.all": onSlide(selectAll),
	"select.none": onSlide(selectNone),
	"select.next": onSlide(() => selectNeighbour("next")),
	"select.previous": onSlide(() => selectNeighbour("previous")),
	"text.edit": onSlide(editText),
	"text.type": onSlide((args) => {
		const text = optionalText(args, "text");
		editedNow();
		if (text === undefined) throw new Error(t("problem.text", { name: "text" }));
		typeText(text);
	}),
	"text.select": onSlide(selectCharacters),
};
