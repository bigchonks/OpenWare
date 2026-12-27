import {
	choiceOf,
	type TransitionChoice,
	type WrittenEffect,
	writtenEffect,
} from "./transition-gallery.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	element,
	findChild,
	isSameElement,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The transition into a slide, and when the show goes on from it. */
export interface SlideTransition {
	/** The effect as the slide's file writes it, or null without one. */
	readonly effect: WrittenEffect | null;
	/** The transition of the menu that the effect is, or undefined without one or for an effect that the menu does not list. */
	readonly choice: TransitionChoice | undefined;
	/** How long it lasts, in seconds: 0 without an effect. */
	readonly duration: number;
	/** The p:sndAc that starts or stops a sound with it, if any. */
	readonly sound: XmlElement | undefined;
	/** Whether a click in the show goes on from the slide. */
	readonly onMouseClick: boolean;
	/** The seconds after which the show goes on by itself, or null when it does not. */
	readonly after: number | null;
}

const COMPATIBILITY = "http://schemas.openxmlformats.org/markup-compatibility/2006";

/** The namespaces of the effects newer than the standard, by the prefixes that name them. */
const NAMESPACES: Readonly<Record<string, string>> = {
	p14: "http://schemas.microsoft.com/office/powerpoint/2010/main",
	p15: "http://schemas.microsoft.com/office/powerpoint/2012/main",
	p159: "http://schemas.microsoft.com/office/powerpoint/2015/09/main",
};

/** The extension that marks an effect whose element cannot tell that it runs inwards. */
const INWARD_EXTENSION = "{6F1D2A54-93C7-4E0B-8B7A-2D5E1C9F4A36}";

/** How long the speeds of the standard last, in seconds, from the shortest. */
const SPEEDS = [
	{ speed: "fast", duration: 0.5 },
	{ speed: "med", duration: 0.75 },
	{ speed: "slow", duration: 1 },
] as const;

/** The longest that a transition lasts, and that a slide waits before it goes on, in seconds. */
export const LONGEST_TRANSITION = 59;
export const LONGEST_WAIT = 86_399;

/** What a p:transition holds besides its effect. */
const BESIDE_EFFECT: ReadonlySet<string> = new Set(["p:sndAc", "p:extLst"]);

/** The child of a slide's root element that holds its transition: the p:transition itself, or the mc:AlternateContent with one for each kind of reader. */
function transitionHolder(root: XmlElement): XmlElement | undefined {
	return childElements(root).find(
		(child) =>
			child.name === "p:transition" ||
			(child.name === "mc:AlternateContent" &&
				findChild(child, "mc:Choice/p:transition") !== undefined),
	);
}

/** The p:transition of a slide, the newest one where it holds more. */
function transitionElement(root: XmlElement): XmlElement | undefined {
	const holder = transitionHolder(root);
	return holder?.name === "p:transition" ? holder : findChild(holder, "mc:Choice/p:transition");
}

function readEffect(transition: XmlElement | undefined): WrittenEffect | null {
	const effect = childElements(transition).find(({ name }) => !BESIDE_EFFECT.has(name));
	if (effect === undefined) return null;
	const extensions = childrenNamed(findChild(transition, "p:extLst"), "p:ext");
	const isInward = extensions.some(({ attributes }) => attributes.uri === INWARD_EXTENSION);
	return { element: effect, isInward };
}

function readDuration(transition: XmlElement | undefined): number {
	const { spd } = transition?.attributes ?? {};
	const { duration } = SPEEDS.find(({ speed }) => speed === spd) ?? SPEEDS[0];
	const milliseconds = numberAttribute(transition, "p14:dur", duration * 1000);
	return Math.min(LONGEST_TRANSITION, Math.max(0, milliseconds / 1000));
}

function readAfter(transition: XmlElement | undefined): number | null {
	const milliseconds = numberAttribute(transition, "advTm", -1);
	return milliseconds < 0 ? null : Math.min(LONGEST_WAIT, milliseconds / 1000);
}

/** Reads the transition of the slide whose root element is `root`. */
export function readTransition(root: XmlElement): SlideTransition {
	const transition = transitionElement(root);
	const effect = readEffect(transition);
	return {
		effect,
		choice: effect === null ? undefined : choiceOf(effect),
		duration: effect === null ? 0 : readDuration(transition),
		sound: findChild(transition, "p:sndAc"),
		onMouseClick: booleanAttribute(transition, "advClick") ?? true,
		after: readAfter(transition),
	};
}

/** The speed of the standard that comes closest to a duration, for readers that know no other. */
function speedOf(duration: number): string {
	return (SPEEDS.find((each) => duration <= each.duration) ?? SPEEDS[2]).speed;
}

/** A p:transition with an effect, or none, for a reader that knows durations when `isExact`. */
function transitionXml(
	{ duration, sound, onMouseClick, after }: SlideTransition,
	effect: WrittenEffect | null,
	isExact: boolean,
): XmlElement {
	const attributes = {
		spd: effect === null ? undefined : speedOf(duration),
		"p14:dur": isExact ? Math.round(duration * 1000) : undefined,
		"xmlns:p14": isExact ? NAMESPACES.p14 : undefined,
		advClick: onMouseClick ? undefined : 0,
		advTm: after === null ? undefined : Math.round(after * 1000),
	};
	const extension = element("p:ext", { uri: INWARD_EXTENSION });
	return element("p:transition", attributes, [
		...(effect === null ? [] : [effect.element]),
		...(sound === undefined ? [] : [sound]),
		...(effect?.isInward ? [element("p:extLst", {}, [extension])] : []),
	]);
}

/** The effect for readers that know the standard alone: the same one where it is of the standard, or else a fade. */
function standardEffect(effect: WrittenEffect): WrittenEffect {
	if (effect.element.name.startsWith("p:")) return effect;
	return { element: element("p:fade"), isInward: false };
}

/** The child of a slide's root element that holds a transition, or undefined for a slide that needs none. */
function holderXml(transition: SlideTransition): XmlElement | undefined {
	const { effect, sound, onMouseClick, after } = transition;
	if (effect === null) {
		const isUsual = sound === undefined && onMouseClick && after === null;
		return isUsual ? undefined : transitionXml(transition, null, false);
	}
	const [prefix = "p"] = effect.element.name.split(":");
	const needed = prefix === "p" ? "p14" : prefix;
	const choice = element(
		"mc:Choice",
		{ [`xmlns:${needed}`]: NAMESPACES[needed], Requires: needed },
		[transitionXml(transition, effect, true)],
	);
	const fallback = element("mc:Fallback", {}, [
		transitionXml(transition, standardEffect(effect), false),
	]);
	return element("mc:AlternateContent", { "xmlns:mc": COMPATIBILITY }, [choice, fallback]);
}

/** A slide's root element with `holder` holding its transition, or without one for undefined. */
function withHolder(root: XmlElement, holder: XmlElement | undefined): XmlElement {
	const before = transitionHolder(root);
	if (holder === undefined && before === undefined) return root;
	if (holder !== undefined && before !== undefined && isSameElement(holder, before)) return root;
	const others = childElements(root).filter((child) => child !== before);
	// A transition comes after the slide's content and colours, and before its animation.
	const place = others.findLastIndex(({ name }) => ["p:cSld", "p:clrMapOvr"].includes(name)) + 1;
	const added = holder === undefined ? [] : [holder];
	return withChildren(root, [...others.slice(0, place), ...added, ...others.slice(place)]);
}

/** A slide's root element with the transition given in place of its own, or `root` itself when that is the same. */
export function withTransition(root: XmlElement, transition: SlideTransition): XmlElement {
	return withHolder(root, holderXml(transition));
}

/** A transition with the effect of a choice of the menu, or with none for null. */
export function withChoice(
	transition: SlideTransition,
	choice: TransitionChoice | null,
	duration: number,
): SlideTransition {
	return {
		...transition,
		effect: choice === null ? null : writtenEffect(choice),
		choice: choice ?? undefined,
		duration: choice === null ? 0 : duration,
	};
}

/** What holds a slide's transition in its root element, to be copied to other slides. */
export { transitionHolder, withHolder };
