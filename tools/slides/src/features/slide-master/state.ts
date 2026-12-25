import type { SlidesMasterSelection } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { numberFrom, optionalText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { currentMaster, currentSlide, presentation, slides } from "../../model/document.ts";
import { namedLayout } from "../../model/named-layout.ts";
import type { Layout, Master } from "../../model/presentation.ts";
import { switchView } from "../../model/switch-view.ts";
import { type View, view } from "../../model/view.ts";
import { t } from "../../text.ts";

/** What the thumbnail pane of Slide Master view shows: a slide master, or with `layout` one of its layouts. */
export interface Pattern {
	readonly master: Master;
	readonly layout: Layout | undefined;
}

/** The path of the part that is selected in Slide Master view. */
const [selectedPath, setSelectedPath] = createSignal("");
/** The view that Close Master View goes back to. */
let viewBefore: View = "normal";

/** Whether Slide Master view shows. */
export function isMasterView(): boolean {
	return view() === "slide-master";
}

/** Every slide master, each followed by its layouts. */
export function patterns(): Pattern[] {
	const masters = presentation()?.masters ?? [];
	return masters.flatMap((master) => [
		{ master, layout: undefined },
		...master.layouts.map((layout) => ({ master, layout })),
	]);
}

function pathOf({ master, layout }: Pattern): string {
	return (layout ?? master).path;
}

/** The slide master or layout that is selected, or the first master where that one is gone. */
export function selectedPattern(): Pattern | undefined {
	const all = patterns();
	return all.find((pattern) => pathOf(pattern) === selectedPath()) ?? all[0];
}

/** What the thumbnail pane calls a slide master or layout. */
export function patternName({ master, layout }: Pattern): string {
	return layout === undefined
		? t("master.master-name", { name: master.theme.name })
		: t("master.layout-name", { name: layout.name });
}

/** Which slides use a slide master or layout, as its tooltip tells it. */
export function patternUse({ master, layout }: Pattern): string {
	const users = slides().flatMap((slide, index) => {
		const isUsed = layout === undefined ? slide.master === master : slide.layout === layout;
		return isUsed ? [index + 1] : [];
	});
	if (users.length === 0) return t("master.unused");
	return t("master.used-by", { count: users.length, slides: users.join(", ") });
}

/** The position of a pattern's master, from 1. */
export function masterPosition({ master }: Pattern): number {
	return (presentation()?.masters.indexOf(master) ?? -1) + 1;
}

/** What Slide Master view adds to the state of the session. */
export function masterState(): {
	masterThumbnails: string[];
	masterSelection: SlidesMasterSelection | null;
} {
	const selected = selectedPattern();
	if (!isMasterView() || selected === undefined) {
		return { masterThumbnails: [], masterSelection: null };
	}
	const layout = selected.layout?.name ?? null;
	return {
		masterThumbnails: patterns().map(patternName),
		masterSelection: { master: masterPosition(selected), layout },
	};
}

/** Shows Slide Master view with the current slide's layout selected, or without slides the first master. */
function openMasterView(): void {
	if (isMasterView()) return;
	viewBefore = view();
	batch(() => {
		setSelectedPath((currentSlide()?.layout ?? currentMaster())?.path ?? "");
		switchView("slide-master");
	});
}

function selectPattern(args: Arguments): void {
	const masters = presentation()?.masters ?? [];
	const selected = selectedPattern();
	const usual = selected === undefined ? 1 : masterPosition(selected);
	const position = numberFrom({ master: args.master ?? usual }, "master", {
		least: 1,
		most: masters.length,
	});
	const name = optionalText(args, "layout");
	const master = masters[position - 1];
	if (master === undefined) return;
	setSelectedPath((name === undefined ? master : namedLayout(master.layouts, name)).path);
}

/** A command that only Slide Master view has a use for. */
function inMasterView(run: Command["run"]): Command {
	return { run, disabled: () => !isMasterView() };
}

export const commands: Commands = {
	"view.slide-master": { run: openMasterView, disabled: () => presentation() === null },
	"master.close": inMasterView(() => switchView(viewBefore)),
	"master.select": inMasterView(selectPattern),
};
