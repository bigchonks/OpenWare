import type { HeadlessSession, PressParagraph } from "@openware/tool-sdk/headless";
import type { Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import {
	formatParagraphs,
	hasNoParagraph,
	isEveryParagraph,
} from "../../model/format-paragraphs.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { withProperty } from "../../model/properties.ts";
import { element } from "../../model/xml.ts";
import { t } from "../../text.ts";

type Alignment = PressParagraph["align"];

/** What w:jc calls each alignment. */
const WRITTEN: Readonly<Record<Alignment, string>> = {
	left: "left",
	centre: "center",
	right: "right",
	justified: "both",
	distributed: "distribute",
};

/** Whether every selected paragraph has an alignment. */
function isAligned(align: Alignment): boolean {
	return isEveryParagraph((look) => look.align === align);
}

/** The command that aligns the paragraphs, or back to the left when all of them already have its alignment. */
function alignCommand(align: Alignment, name: () => string): Command {
	return {
		run() {
			const next = isAligned(align) ? "left" : align;
			const property = element("w:jc", { "w:val": WRITTEN[next] });
			formatParagraphs(name(), (own) => withProperty(own, property));
		},
		disabled: hasNoParagraph,
	};
}

/** The command of an alignment with a button in the Paragraph toolbar, which reads as pressed while it applies. */
function buttonCommand(align: Alignment, name: () => string): Command {
	return {
		...alignCommand(align, name),
		pressed: () => (isAligned(align) ? name() : undefined),
	};
}

export const commands: Commands = {
	"paragraph.align-left": buttonCommand("left", () => t("align.left")),
	"paragraph.align-centre": buttonCommand("centre", () => t("align.centre")),
	"paragraph.align-right": buttonCommand("right", () => t("align.right")),
	"paragraph.justify": buttonCommand("justified", () => t("align.justify")),
	"paragraph.distribute": alignCommand("distributed", () => t("align.distribute")),
};

/** The actions of the Paragraph toolbar, the Align menu and the keys, as the session's state has them now. */
export function alignmentActions(session: HeadlessSession, state: CommandState) {
	const { plain, toggle } = commandActions(session, state);
	return {
		left: toggle("paragraph.align-left", t("align.left"), "Ctrl+L"),
		centre: toggle("paragraph.align-centre", t("align.centre"), "Ctrl+E"),
		right: toggle("paragraph.align-right", t("align.right"), "Ctrl+R"),
		justify: toggle("paragraph.justify", t("align.justify"), "Ctrl+J"),
		distribute: {
			...plain("paragraph.distribute", t("align.distribute"), "Ctrl+Shift+J"),
			checked: isAligned("distributed"),
		},
	} satisfies Readonly<Record<string, MenuAction>>;
}
