import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { requiredChoice } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import {
	formatParagraphs,
	hasNoParagraph,
	isEveryParagraph,
} from "../../model/format-paragraphs.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type Direction, directionOf, withDirection } from "../../model/paragraph-direction.ts";
import { propertiesOf, withoutProperties } from "../../model/properties.ts";
import { t } from "../../text.ts";

const DIRECTION = "paragraph.direction";

const DIRECTIONS = ["left-to-right", "right-to-left"] as const satisfies readonly Direction[];

/** Has the selected paragraphs run in a direction. What the style of one gives already is not written. */
function turnParagraphs(direction: Direction): void {
	formatParagraphs(t("text-direction.menu"), (own, { look }, block) => {
		if (look.direction === direction) return own;
		const plain = propertiesOf(withoutProperties(own, "w:bidi"));
		const inherited = directionOf(currentDocument().looks.propertiesIn(block, plain));
		return withDirection(own, direction, inherited);
	});
}

export const commands: Commands = {
	[DIRECTION]: {
		run: (args) => turnParagraphs(requiredChoice(args, "direction", DIRECTIONS)),
		disabled: hasNoParagraph,
	},
};

/** The Text Direction submenu of the Format menu, which checks the direction that all the paragraphs run in. */
export function textDirectionAction(session: HeadlessSession, state: CommandState): MenuAction {
	const menu = commandActions(session, state).plain(DIRECTION, t("text-direction.menu"));
	const items = DIRECTIONS.map((direction) => ({
		...{ label: t(`text-direction.${direction}`), disabled: menu.disabled },
		...{ isChoice: true, checked: isEveryParagraph((look) => look.direction === direction) },
		run: () => void runCommand(session, DIRECTION, { direction }),
	}));
	return { ...menu, submenu: items };
}
