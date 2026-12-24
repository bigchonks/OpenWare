import { givenText } from "../../model/arguments.ts";
import { changeLayout } from "../../model/change-layout.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import {
	changeSlides,
	documentPackage,
	isSelected,
	leaveSlide,
	objectSelection,
	slides,
} from "../../model/document.ts";
import { namedLayout } from "../../model/named-layout.ts";
import { findObject } from "../../model/object-selection.ts";
import type { OfficePackage } from "../../model/package.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { resetSlide } from "../../model/reset-slide.ts";
import { onSlide } from "../../model/slide-command.ts";

/** Changes the selected slides in one change to the presentation. Nothing on the slide stays selected when an object that was is gone. */
function changeSelected(change: (pack: OfficePackage, slide: DrawnSlide) => OfficePackage): void {
	const pack = documentPackage();
	if (pack === null) return;
	changeSlides(slides().filter(isSelected).reduce(change, pack));
	const isLost = [...objectSelection().names].some((name) => findObject(name) === undefined);
	if (isLost) leaveSlide();
}

/** Gives each selected slide the layout of its own master that has the name given. */
function setLayout(args: Arguments): void {
	const name = givenText(args, "layout");
	changeSelected((pack, slide) =>
		changeLayout(pack, slide, namedLayout(slide.master.layouts, name)),
	);
}

export const commands: Commands = {
	"slide.layout": onSlide(setLayout),
	"slide.reset": onSlide(() => changeSelected(resetSlide)),
};
