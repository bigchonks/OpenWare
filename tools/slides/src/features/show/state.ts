import type { SlidesDrawnObject, SlidesShow } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import {
	choice,
	finiteNumber,
	numberFrom,
	optionalFlag,
	optionalText,
} from "../../model/arguments.ts";
import { forgetChosenShape } from "../../model/chosen-shape.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { idOf } from "../../model/copy-objects.ts";
import {
	currentPosition,
	documentPackage,
	leaveSlide,
	presentationNumber,
	selectSlide,
	slides,
} from "../../model/document.ts";
import type { Effect } from "../../model/effects.ts";
import { destinationOf } from "../../model/link-target.ts";
import { linkOf } from "../../model/object-link.ts";
import { everyObject, textHolders } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { endPreview, passPreviewTime } from "../../model/preview.ts";
import { type DrawnLink, linkKey } from "../../model/read-link.ts";
import { onSlide } from "../../model/slide-command.ts";
import { t } from "../../text.ts";
import { drawnOpacity } from "./logic/drawn-opacity.ts";
import { type Scheduled, scheduleEffects } from "./logic/schedule-effects.ts";

/** The slide a running show is at, and what its screen shows. */
interface Running {
	/** The number of the presentation it shows. Opening another one ends it. */
	readonly presentation: number;
	/** The slide's position, from 1. */
	readonly slide: number;
	readonly screen: SlidesShow["screen"];
	/** What was on screen before the slide, which its transition starts from, or null for a black screen. */
	readonly from: Scene | null;
}

/** A slide with what of its animation has played on it. */
interface Scene {
	readonly slide: DrawnSlide;
	readonly plays: readonly Play[];
}

/** A click step of the slide that has started, or the effects that a click on an object started. */
interface Play {
	readonly step: number | null;
	readonly trigger: string | null;
	/** The time since it started, in seconds: negative while the transition into the slide still plays, and infinite once it was left for what came after it. */
	readonly elapsed: number;
}

/** The longest time that show.wait lets pass at once, in seconds: a day. */
const LONGEST_WAIT = 86_400;

/** The time that rounding may leave of a transition at its end, in seconds. */
const ROUNDING = 1e-6;

/** How long the slide has shown, in seconds: negative while the transition into it plays. Nothing draws it, so nothing needs to know when it changes. */
let timeOnSlide = 0;

const [running, setRunning] = createSignal<Running | null>(null);
/** What has played on the slide, in order. Apart from the show itself, as it changes with every moment that passes. */
const [plays, setPlays] = createSignal<readonly Play[]>([]);

/** The running show, or null while none runs. */
function currentShow(): Running | null {
	const show = running();
	return show?.presentation === presentationNumber() ? show : null;
}

/** Whether a show runs, which covers the rest of the tool. */
export function isShowing(): boolean {
	return currentShow() !== null;
}

/** What the show's screen shows, or null while none runs. */
export function shownScreen(): SlidesShow["screen"] | null {
	return currentShow()?.screen ?? null;
}

/** The slide the show is at, also while another screen covers it. */
export function shownSlide(): DrawnSlide | undefined {
	const show = currentShow();
	return show === null ? undefined : slides()[show.slide - 1];
}

/** The position of the slide the show is at, from 1, or 0 while none runs. */
export function shownPosition(): number {
	return currentShow()?.slide ?? 0;
}

/** The commands that do something while a show runs. All others wait for its end. */
const WHILE_SHOWING = /^(save$|dialog\.|show\.(?!from-))/;

/** Whether a command waits for the running show to end. */
export function waitsForShow(command: string): boolean {
	return isShowing() && !WHILE_SHOWING.test(command);
}

/** Ends the show without going back to its slide, as a new session starts. */
export function resetShow(): void {
	setRunning(null);
}

const schedules = new WeakMap<readonly Effect[], readonly Scheduled<Effect>[]>();

/** The effects of a slide with when they play. */
function scheduleOf({ effects }: DrawnSlide): readonly Scheduled<Effect>[] {
	const known = schedules.get(effects) ?? scheduleEffects(effects);
	schedules.set(effects, known);
	return known;
}

/** How many click steps a slide has. */
function stepCount(slide: DrawnSlide | undefined): number {
	const steps = slide === undefined ? [] : scheduleOf(slide).map(({ step }) => step ?? 0);
	return Math.max(0, ...steps);
}

/** How many click steps of the slide have played. */
function stepNow(): number {
	return Math.max(0, ...plays().map(({ step }) => step ?? 0));
}

/** The time since the step or click that an effect plays in started, or null while it has not. */
function elapsedOf(
	{ step, trigger }: Scheduled<Effect>,
	played: readonly Play[] = plays(),
): number | null {
	const play = played.findLast((each) => each.step === step && each.trigger === trigger);
	return play?.elapsed ?? null;
}

function opacityBy(effects: readonly Scheduled<Effect>[], played: readonly Play[]): number {
	return drawnOpacity(
		effects.map((effect) => ({
			isEntrance: effect.kind === "entr",
			isExit: effect.kind === "exit",
			fades: effect.fades,
			start: effect.startsAt,
			duration: effect.duration,
			elapsed: elapsedOf(effect, played),
		})),
	);
}

/** How opaque an object is drawn, and each paragraph of its text, from 0 to 1. */
interface Opacities {
	readonly object: number;
	readonly paragraphs: readonly number[];
}

const SHOWN: Opacities = { object: 1, paragraphs: [] };

function opacitiesIn({ slide, plays: played }: Scene, object: DrawnObject): Opacities {
	const id = idOf(object);
	const effects = scheduleOf(slide).filter((each) => each.target === id);
	const whole = opacityBy(
		effects.filter(({ paragraphs }) => paragraphs === null),
		played,
	);
	const paragraphs = (object.text?.paragraphs ?? []).map((_, index) => {
		const own = effects.filter(
			({ paragraphs: range }) => range !== null && range.first <= index && index <= range.last,
		);
		return whole * opacityBy(own, played);
	});
	return { object: whole, paragraphs };
}

/** What is on screen now, or null while no slide is. */
function sceneNow(): Scene | null {
	const slide = shownSlide();
	return slide === undefined || shownScreen() !== "slide" ? null : { slide, plays: plays() };
}

/** How opaque an object, and each paragraph of its text, is drawn by the effects of the slide now. */
export function opacitiesOf(object: DrawnObject): Opacities {
	const slide = shownSlide();
	return slide === undefined ? SHOWN : opacitiesIn({ slide, plays: plays() }, object);
}

/** What the transition into the slide starts from, as it was drawn then, or null for a black screen. */
export function sceneBefore(): {
	readonly slide: DrawnSlide;
	opacitiesOf(object: DrawnObject): Opacities;
} | null {
	const from = currentShow()?.from ?? null;
	if (from === null) return null;
	return { slide: from.slide, opacitiesOf: (object) => opacitiesIn(from, object) };
}

/** Whether an effect of the slide is playing now, and so changes as time passes. */
function isPlaying(): boolean {
	const slide = shownSlide();
	if (slide === undefined) return false;
	if (transitionShare() !== null) return true;
	return scheduleOf(slide).some((effect) => {
		const elapsed = elapsedOf(effect);
		return elapsed !== null && elapsed < effect.startsAt + effect.duration;
	});
}

/** The share of the transition into the slide that has played, or null while none plays. */
export function transitionShare(): number | null {
	const duration = shownSlide()?.transition.duration ?? 0;
	const elapsed = plays().find(({ step }) => step === 0)?.elapsed ?? 0;
	return elapsed > -ROUNDING ? null : 1 + elapsed / duration;
}

/** The seconds after which the slide on screen goes on by itself, or null when it does not. */
function advanceTime(): number | null {
	return shownScreen() === "slide" ? (shownSlide()?.transition.after ?? null) : null;
}

/** Whether the show changes as time passes: an effect plays, or the slide goes on by itself. */
export function isTimed(): boolean {
	return isPlaying() || advanceTime() !== null;
}

/** How long the effects that have started still play, in seconds. */
function effectsLeft(slide: DrawnSlide): number {
	const ends = scheduleOf(slide).map((effect) => {
		const elapsed = elapsedOf(effect);
		return elapsed === null ? 0 : effect.startsAt + effect.duration - elapsed;
	});
	return Math.max(0, ...ends);
}

/** The time until the slide goes on by itself, once its effects are over, in seconds, or null when it does not. */
function timeLeft(): number | null {
	const [slide, after] = [shownSlide(), advanceTime()];
	if (slide === undefined || after === null) return null;
	return Math.max(after - timeOnSlide, effectsLeft(slide));
}

/** Lets time pass on the slide where the show is. */
function passOnSlide(seconds: number): void {
	if (shownScreen() === "slide") timeOnSlide += seconds;
	setPlays((all) => all.map((play) => ({ ...play, elapsed: play.elapsed + seconds })));
}

/** Lets time pass in the running show, which goes on to other slides as it does. */
export function passTime(seconds: number): void {
	let left = seconds;
	batch(() => {
		// Ends, as each turn goes to a later slide or to the end screen.
		for (let next = timeLeft(); next !== null && next <= left + ROUNDING; next = timeLeft()) {
			passOnSlide(next);
			left = Math.max(0, left - next);
			goToNextSlide();
		}
		passOnSlide(left);
	});
}

/** The slide that the show went on to and of which no click has played yet, or undefined after a step back. */
export function enteredSlide(): DrawnSlide | undefined {
	const isEntered = plays().some(({ step, elapsed }) => step === 0 && Number.isFinite(elapsed));
	return isEntered ? shownSlide() : undefined;
}

/** What has played so far, with every effect of it at its end. */
function finishedPlays(): Play[] {
	return plays().map((play) => ({ ...play, elapsed: Number.POSITIVE_INFINITY }));
}

/** Shows the slide at a position with none of its click steps played, after its transition, or at once with all of them. */
function showSlide(position: number, played: "none" | "all" = "none"): void {
	const slide = slides()[position - 1];
	const count = played === "all" ? stepCount(slide) : 0;
	const start = played === "all" ? 0 : -(slide?.transition.duration ?? 0);
	const elapsed = played === "all" ? Number.POSITIVE_INFINITY : start;
	const from = sceneNow();
	const steps = Array.from({ length: count + 1 }, (_, step) => ({ step, trigger: null, elapsed }));
	batch(() => {
		setRunning({ presentation: presentationNumber(), slide: position, screen: "slide", from });
		setPlays(steps);
		timeOnSlide = start;
	});
}

/** Changes what the screen shows in place of the slide, which stays where it is. */
function showScreen(screen: SlidesShow["screen"]): void {
	setRunning((show) => (show === null ? null : { ...show, screen }));
}

function startShow(position: number): void {
	batch(() => {
		endPreview();
		leaveSlide();
		forgetChosenShape();
		showSlide(position);
	});
}

function startFromBeginning(): void {
	const first = slides().findIndex((slide) => !slide.hidden);
	if (first === -1) throw new Error(t("problem.all-hidden"));
	startShow(first + 1);
}

/** Checks the answers to what the end of a show may ask. Slides has no show ink and no rehearsals yet, so it asks nothing. */
function checkAnswers(args: Arguments): void {
	choice(args, "ink", { choices: ["keep", "discard"], usual: undefined });
	choice(args, "timings", { choices: ["yes", "no"], usual: undefined });
}

/** Ends the show, with the slide it was at as the current one. */
function endShow(): void {
	const position = shownPosition();
	batch(() => {
		setRunning(null);
		if (slides()[position - 1] !== undefined) selectSlide(position, "single");
	});
}

/** Goes to the next slide that is not hidden, or to the end screen after the last one. */
function goToNextSlide(): void {
	const position = shownPosition();
	const next = slides().findIndex((slide, index) => index >= position && !slide.hidden);
	if (next === -1) showScreen("end");
	else showSlide(next + 1);
}

/** Plays the next click step, or goes to the next slide, to the end screen after the last one, and from there back to the editor. */
function goOn(): void {
	if (shownScreen() === "end") {
		endShow();
		return;
	}
	const step = stepNow();
	if (step < stepCount(shownSlide())) {
		batch(() => {
			showScreen("slide");
			setPlays([...finishedPlays(), { step: step + 1, trigger: null, elapsed: 0 }]);
		});
		return;
	}
	goToNextSlide();
}

/** Goes back from the end screen, takes back the last click step, or goes to the slide before. At the first one it does nothing. */
function goBack(): void {
	const step = stepNow();
	if (shownScreen() === "end") {
		showScreen("slide");
		timeOnSlide = 0;
		return;
	}
	if (step > 0) {
		batch(() => {
			showScreen("slide");
			setPlays(finishedPlays().filter((play) => play.step !== step));
		});
		return;
	}
	const position = shownPosition();
	const previous = slides().findLastIndex((slide, index) => index < position - 1 && !slide.hidden);
	if (previous !== -1) showSlide(previous + 1, "all");
}

/** Covers the slide with a black or white screen, or shows it again. */
function coverSlide(args: Arguments, screen: "black" | "white"): void {
	const isCovered = shownScreen() === screen;
	const isOn = optionalFlag(args, "on") ?? !isCovered;
	if (isOn) showScreen(screen);
	else if (isCovered) showScreen("slide");
}

/** The object on screen that an argument names, or undefined when it is left out. Throws when there is none of that name. */
function givenObject(args: Arguments): DrawnObject | undefined {
	const name = optionalText(args, "object");
	if (name === undefined) return undefined;
	const object = everyObject(shownSlide()?.objects ?? []).find((each) => each.name === name);
	if (object !== undefined) return object;
	throw new Error(t("problem.no-object", { name, number: shownPosition() }));
}

/** The link that a click on an object is on: the object's own, or the one in its text that `key` tells. */
function clickedLink(object: DrawnObject, key: string | undefined): DrawnLink | undefined {
	if (key === undefined) return linkOf(object) ?? undefined;
	const runs = textHolders(object)
		.flatMap(({ text }) => text?.paragraphs ?? [])
		.flatMap((paragraph) => paragraph.runs);
	return runs.map(({ link }) => link ?? undefined).find((link) => link && linkKey(link) === key);
}

/** Follows a link of the slide the show is at. Gives the address or the position of the slide that it leads to, or undefined where there is none to go to. */
function followLink(link: DrawnLink): string | number | undefined {
	const pack = documentPackage();
	const destination = pack === null ? undefined : destinationOf(pack, shownPosition(), link);
	if (typeof destination === "number") showSlide(destination);
	return destination;
}

/** Plays the effects that a click on the object starts. Gives whether there are any. */
function playTriggered(object: DrawnObject): boolean {
	const trigger = idOf(object);
	const isTrigger = shownSlide()?.effects.some((effect) => effect.trigger === trigger) ?? false;
	if (isTrigger) setPlays((all) => [...all, { step: null, trigger, elapsed: 0 }]);
	return isTrigger;
}

/** Clicks on the slide or on one of its objects. Gives where the link that it followed leads, if any. */
function clickShow(args: Arguments): string | number | undefined {
	checkAnswers(args);
	const object = givenObject(args);
	const key = optionalText(args, "link");
	const isOnSlide = shownScreen() === "slide";
	if (isOnSlide && object !== undefined) {
		if (playTriggered(object)) return undefined;
		const link = clickedLink(object, key);
		const destination = link && followLink(link);
		if (destination !== undefined) return destination;
	}
	if (!isOnSlide || shownSlide()?.transition.onMouseClick) goOn();
	return undefined;
}

function letTimePass(args: Arguments): void {
	const seconds = finiteNumber(args, "seconds");
	if (seconds < 0 || seconds > LONGEST_WAIT) {
		throw new Error(t("problem.range", { name: "seconds", least: 0, most: LONGEST_WAIT }));
	}
	passTime(seconds);
	passPreviewTime(seconds);
}

/** A command of the running show, disabled while none runs. */
function inShow(run: Command["run"]): Command {
	return { run, disabled: () => !isShowing() };
}

/** A command that moves through the running show, or else through what Reading View plays. */
function inShowOr(run: Command["run"], reading: Command): Command {
	return {
		run: (args) => (isShowing() ? run(args) : reading.run(args)),
		disabled: () => !isShowing() && (reading.disabled?.() ?? false),
	};
}

/** The commands of the show. Without one running, show.next and show.previous do what `reading` gives for Reading View. */
export function showCommands(reading: { next: Command; previous: Command }): Commands {
	return {
		"show.from-beginning": onSlide(startFromBeginning),
		"show.from-current": onSlide(() => startShow(currentPosition() ?? 1)),
		"show.next": inShowOr((args) => {
			checkAnswers(args);
			goOn();
		}, reading.next),
		"show.previous": inShowOr(goBack, reading.previous),
		"show.go-to": inShow((args) =>
			showSlide(numberFrom(args, "slide", { least: 1, most: slides().length })),
		),
		"show.first": inShow(() => showSlide(1)),
		"show.last": inShow(() => showSlide(slides().length)),
		"show.black-screen": inShow((args) => coverSlide(args, "black")),
		"show.white-screen": inShow((args) => coverSlide(args, "white")),
		"show.end": inShow((args) => {
			checkAnswers(args);
			endShow();
		}),
		"show.click": inShow(clickShow),
		// Objects have no mouse-over actions yet, so the pointer only has to be on one that is there.
		"show.hover": inShow((args) => void givenObject(args)),
		"show.wait": { run: letTimePass },
	};
}

/** What the status of the Slide Show controls reads. */
export function showStatus(): string {
	return t("status.slide", { slide: shownPosition(), count: slides().length });
}

function drawnState(object: DrawnObject): SlidesDrawnObject {
	const { object: opacity, paragraphs } = opacitiesOf(object);
	const { name, left, top } = object;
	return { name, opacity, left, top, paragraphs };
}

/** The running show as the session's state tells it, or null while none runs. */
export function showState(): SlidesShow | null {
	const show = currentShow();
	const slide = shownSlide();
	if (show === null) return null;
	return {
		mode: "full",
		slide: show.slide,
		screen: show.screen,
		step: stepNow(),
		steps: stepCount(slide),
		transition: transitionShare(),
		objects: (slide?.objects ?? []).map(drawnState),
		status: showStatus(),
		ink: [],
		inkMarkup: true,
		laser: null,
		presenter: null,
		rehearsal: null,
	};
}
