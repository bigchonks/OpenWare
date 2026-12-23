import { addSlide } from "../../model/add-slide.ts";
import { optionalText } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import {
	changePresentation,
	currentPosition,
	currentSlide,
	documentPackage,
	presentation,
} from "../../model/document.ts";
import type { Layout } from "../../model/presentation.ts";
import { t } from "../../text.ts";

/** The layouts a new slide may have: those of the current slide's master, or of the first without slides. */
function layoutsNow(): readonly Layout[] {
	const master = currentSlide()?.master ?? presentation()?.masters[0];
	return master?.layouts ?? [];
}

/** The layout New Slide picks: Title and Content after a Title Slide, else the current slide's, or Title Slide without slides. */
function usualLayout(layouts: readonly Layout[]): Layout | undefined {
	const current = currentSlide()?.layout;
	if (current !== undefined && current.type !== "title") return current;
	const type = current === undefined ? "title" : "obj";
	return layouts.find((layout) => layout.type === type) ?? current ?? layouts[0];
}

function namedLayout(layouts: readonly Layout[], name: string): Layout {
	const layout = layouts.find((each) => each.name === name);
	if (layout === undefined) throw new Error(t("problem.no-layout", { name }));
	return layout;
}

export const commands: Commands = {
	"slide.new": {
		run(args) {
			const pack = documentPackage();
			const layouts = layoutsNow();
			const name = optionalText(args, "layout");
			const layout = name === undefined ? usualLayout(layouts) : namedLayout(layouts, name);
			if (pack === null || layout === undefined) return;
			const added = addSlide(pack, layout, currentPosition() ?? 0);
			changePresentation(added.pack, added.path);
		},
		disabled: () => layoutsNow().length === 0,
	},
};
