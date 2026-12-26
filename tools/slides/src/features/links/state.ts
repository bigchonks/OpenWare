import { batch } from "solid-js";
import { givenChoice, givenText, numberFrom, optionalText } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import {
	changeSlides,
	currentNumber,
	currentPosition,
	currentSlide,
	documentPackage,
	selectSlide,
	setProblem,
	slideName,
	slides,
	type TextRange,
} from "../../model/document.ts";
import { formattedTexts } from "../../model/format-text.ts";
import {
	destinationOf,
	JUMP_NAMES,
	type JumpName,
	type LinkTarget,
	linkTo,
	targetOf,
	withoutUnusedLinks,
} from "../../model/link-target.ts";
import { linkOf, withObjectLink } from "../../model/object-link.ts";
import {
	editedObject,
	editedText,
	selectedCells,
	selectedObjects,
	selectText,
	textObjects,
} from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import type { OfficePackage } from "../../model/package.ts";
import { type DrawnLink, linkElement, linkKey } from "../../model/read-link.ts";
import { withLink } from "../../model/run-properties.ts";
import type { Session } from "../../model/session.ts";
import { plainText } from "../../model/text.ts";
import { changeBodies } from "../../model/text-body.ts";
import { changeRuns, replaceText } from "../../model/text-edit.ts";
import type { XmlElement } from "../../model/xml.ts";
import { oneLine } from "../../shared/one-line.ts";
import { t } from "../../text.ts";
import { type LinkedRange, linkedRanges } from "./logic/linked-ranges.ts";
import { mailAddress } from "./logic/mail-address.ts";
import { readMail } from "./logic/read-mail.ts";
import { webAddress } from "./logic/web-address.ts";

const INSERT = "insert.link";
const OPEN = "edit.open-link";
const REMOVE = "edit.remove-link";

/** An e-mail address as far as a link needs one: a name and a host. */
const EMAIL = /^[^\s@?&]+@[^\s@?&]+$/;

/** What the places that a link leads to from wherever it is are called. */
const JUMP_LABELS = {
	"First Slide": "link.first-slide",
	"Last Slide": "link.last-slide",
	"Next Slide": "link.next-slide",
	"Previous Slide": "link.previous-slide",
} as const satisfies Record<JumpName, string>;

export const linkDialog = commandDialog();

/** Some of an object's text that the commands of links act on. */
interface ActedText extends TextRange {
	readonly object: DrawnObject;
}

/** Where a link is to lead, and the text that shows it where there is none to link. */
interface WantedLink {
	readonly target: LinkTarget;
	readonly name: string;
}

/** A place in the presentation that a link can lead to, as insert.link takes it. */
interface Place {
	readonly slide: JumpName | number;
	readonly label: string;
}

/** The link that some text has: the first that the range reaches into, or else the one at whose edge the text cursor is. */
function linkIn({ object, start, end }: ActedText): LinkedRange<DrawnLink> | undefined {
	const links = linkedRanges(object.text?.paragraphs ?? [], linkKey);
	const reached = links.find((link) => link.start < end && start < link.end);
	if (reached !== undefined || start !== end) return reached;
	return links.find((link) => link.start === start || link.end === start);
}

/** The text of the object being edited to act on: what is selected, else the link or the word at the text cursor, else the cursor's place. */
function editedPart(object: DrawnObject, { start, end }: TextRange): ActedText {
	if (start < end) return { object, start, end };
	const link = linkIn({ object, start, end });
	if (link !== undefined) return { object, start: link.start, end: link.end };
	const parts = formattedTexts()[0]?.parts ?? [];
	return { object, start: parts[0]?.start ?? start, end: parts.at(-1)?.end ?? end };
}

/** The texts to act on: the selected cells' or that of the object being edited. None while objects are selected. */
function actedTexts(): ActedText[] {
	if (selectedCells().length > 0) {
		return textObjects().map((object) => ({
			object,
			start: 0,
			end: plainText(object.text).length,
		}));
	}
	const [object, selection] = [editedObject(), editedText()];
	return object === undefined || selection === null ? [] : [editedPart(object, selection)];
}

/** The link at the text cursor, in the selected text or on the selected objects; null for none. */
function linkNow(): DrawnLink | null {
	const texts = actedTexts();
	const links =
		texts.length > 0
			? texts.map((text) => linkIn(text)?.link ?? null)
			: selectedObjects().map(linkOf);
	return links.find((link) => link !== null) ?? null;
}

/** Whether what is selected, or the text at the cursor, has a link. */
export function hasLink(): boolean {
	return linkNow() !== null;
}

/** Where the link that is selected leads, or undefined for none, or for a place that Slides does not know. */
function targetNow(): LinkTarget | undefined {
	const [pack, slide, link] = [documentPackage(), currentSlide(), linkNow()];
	if (pack === null || slide === undefined || link === null) return undefined;
	return targetOf(pack, slide.path, link);
}

/** The address of the link that is selected, or undefined for none, or for one within the presentation. */
export function linkAddress(): string | undefined {
	const target = targetNow();
	return target !== undefined && "address" in target ? target.address : undefined;
}

function wantedSlide(args: Arguments): WantedLink {
	if (typeof args.slide === "string") {
		const jump = givenChoice(args, "slide", JUMP_NAMES);
		return { target: { jump }, name: t(JUMP_LABELS[jump]) };
	}
	const position = numberFrom(args, "slide", { least: 1, most: slides().length });
	const slide = slides()[position - 1];
	if (slide === undefined) throw new Error(t("problem.no-slide", { number: position }));
	return { target: { path: slide.path }, name: slideName(slide, position) };
}

function wantedMail(args: Arguments): WantedLink {
	const email = givenText(args, "email").trim();
	const subject = oneLine(optionalText(args, "subject") ?? "");
	if (!EMAIL.test(email)) throw new Error(t("problem.email"));
	return { target: { address: mailAddress({ email, subject }) }, name: email };
}

/** Where the arguments of insert.link lead. Throws when that is nowhere. */
function wantedLink(args: Arguments): WantedLink {
	if (args.slide !== undefined) return wantedSlide(args);
	if (args.email !== undefined) return wantedMail(args);
	const address = webAddress(optionalText(args, "address") ?? "");
	if (address === "") throw new Error(t("problem.no-address"));
	return { target: { address }, name: address };
}

/** The text to put in place of the text to link, or undefined to leave it as it is. */
function typedText(texts: readonly ActedText[], given: string, name: string): string | undefined {
	const [only] = texts;
	if (only === undefined || selectedCells().length > 0) return undefined;
	if (given !== "") return given;
	return only.start === only.end ? name : undefined;
}

/** Gives texts a link, or takes theirs away, with `typed` in place of them where it is given. */
function changeTextLinks(
	texts: readonly ActedText[],
	link: XmlElement | null,
	{ pack, typed }: { pack: OfficePackage; typed?: string | undefined },
): void {
	const slideNumber = currentNumber();
	changeBodies(
		texts,
		(body, { start, end }) => {
			const replaced =
				typed === undefined
					? { body, cursor: end }
					: replaceText(body, { start, end, typed, slideNumber, keepsTabs: true });
			const change = (properties: XmlElement) => withLink(properties, link);
			return changeRuns(replaced.body, { start, end: replaced.cursor, slideNumber, change });
		},
		pack,
	);
}

/** Selects the text typed in place of `text`, or puts the cursor after it where only a cursor was. */
function selectTyped({ object, start }: ActedText, typed: string): void {
	const selection = editedText();
	const end = start + typed.length;
	const isCursor = selection?.start === selection?.end;
	selectText(object.name, { start: isCursor ? end : start, end });
}

/** Leaves out the relationships of the current slide that no link uses any more. */
function dropUnusedLinks(): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const left = withoutUnusedLinks(pack, slide.path);
	if (left !== pack) changeSlides(left);
}

function insertLink(args: Arguments): void {
	const wanted = wantedLink(args);
	const given = oneLine(optionalText(args, "text") ?? "");
	const screenTip = oneLine(optionalText(args, "screenTip") ?? "");
	const [start, slide] = [documentPackage(), currentSlide()];
	if (start === null || slide === undefined) return;
	const { pack, link } = linkTo(start, slide.path, wanted.target, screenTip);
	const [texts, holder] = [actedTexts(), linkElement(link)];
	const typed = typedText(texts, given, wanted.name);
	batch(() => {
		if (texts.length > 0) changeTextLinks(texts, holder, { pack, typed });
		else {
			const objects = selectedObjects().map((object) => ({ object }));
			changeObjects(objects, (source) => withObjectLink(source, holder), pack);
		}
		const [only] = texts;
		if (only !== undefined && typed !== undefined) selectTyped(only, typed);
		dropUnusedLinks();
	});
}

function removeLink(): void {
	const pack = documentPackage();
	if (pack === null) return;
	const texts = actedTexts();
	batch(() => {
		if (texts.length > 0) changeTextLinks(texts, null, { pack });
		else {
			const linked = selectedObjects().filter((object) => linkOf(object) !== null);
			changeObjects(
				linked.map((object) => ({ object })),
				(source) => withObjectLink(source, null),
			);
		}
		dropUnusedLinks();
	});
}

/** Shows the slide that the link leads to. Gives its position, or else the address, which the interface opens. */
function openLink(): string | number | undefined {
	const [pack, position, link] = [documentPackage(), currentPosition(), linkNow()];
	if (pack === null || position === null || link === null) return undefined;
	const destination = destinationOf(pack, position, link);
	if (destination === undefined) throw new Error(t("problem.link-place"));
	if (typeof destination === "number") selectSlide(destination, "single");
	return destination;
}

export const commands: Commands = {
	[INSERT]: { run: insertLink, disabled: () => selectedObjects().length === 0 },
	[OPEN]: { run: openLink, disabled: () => !hasLink() },
	[REMOVE]: { run: removeLink, disabled: () => !hasLink() },
};

/** The places in the presentation that a link can lead to: those told from where it is, and every slide. */
export function linkPlaces(): { jumps: Place[]; titles: Place[] } {
	return {
		jumps: JUMP_NAMES.map((slide) => ({ slide, label: t(JUMP_LABELS[slide]) })),
		titles: slides().map((slide, index) => ({
			slide: index + 1,
			label: t("link.slide-title", { number: index + 1, title: slideName(slide, index + 1) }),
		})),
	};
}

/** What a dialog that asks for a link opens with. */
export interface LinkSettings {
	readonly tab: "address" | "place" | "email";
	/** The text that shows the link, or null where there is none to change. */
	readonly text: string | null;
	readonly address: string;
	readonly slide: Place["slide"] | null;
	readonly email: string;
	readonly subject: string;
	readonly screenTip: string;
}

/** What the dialog shows of a target, on the tab for its kind. */
function targetSettings(target: LinkTarget | undefined): Partial<LinkSettings> {
	if (target === undefined) return {};
	if ("jump" in target) return { tab: "place", slide: target.jump };
	if ("path" in target) {
		const index = slides().findIndex(({ path }) => path === target.path);
		return { tab: "place", slide: index === -1 ? null : index + 1 };
	}
	const mail = readMail(target.address);
	return mail === undefined ? { address: target.address } : { tab: "email", ...mail };
}

/** What the dialog opens with: the link that is selected, if any, and the text that shows it. */
export function linkShown(): LinkSettings {
	const texts = actedTexts();
	const [only] = texts;
	const hasText = only !== undefined && selectedCells().length === 0;
	return {
		tab: "address",
		text: hasText ? oneLine(plainText(only.object.text).slice(only.start, only.end)) : null,
		address: "",
		slide: null,
		email: "",
		subject: "",
		screenTip: linkNow()?.screenTip ?? "",
		...targetSettings(targetNow()),
	};
}

/** Runs a command that follows a link. A tool's frame may open no page, so where the link leads to an address, the alert tells it. */
export async function followLink(
	session: Session,
	command: typeof OPEN | "show.click" = OPEN,
	args: Arguments = {},
): Promise<void> {
	try {
		const destination = await session.run(command, args);
		if (typeof destination === "string")
			setProblem(t("link.address-only", { address: destination }));
	} catch {
		// The alert shows the problem that the command met.
	}
}

/** Puts the address of the selected link on the browser's clipboard. */
export function copyLinkAddress(): void {
	const address = linkAddress();
	if (address === undefined) return;
	const give = (event: ClipboardEvent): void => {
		event.preventDefault();
		event.clipboardData?.setData("text/plain", address);
	};
	// Before the listener that copies what is selected, which leaves alone what was answered.
	document.addEventListener("copy", give, { capture: true, once: true });
	document.execCommand("copy");
	document.removeEventListener("copy", give, { capture: true });
}
