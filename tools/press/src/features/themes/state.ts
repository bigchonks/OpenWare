import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { applyTheme } from "../../model/apply-theme.ts";
import { requiredText } from "../../model/arguments.ts";
import {
	builtInTheme,
	isThemeName,
	THEME_NAMES,
	type ThemeName,
} from "../../model/built-in-themes.ts";
import { withTheme } from "../../model/change-theme.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument, isReadOnly } from "../../model/document.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { readTheme } from "../../model/theme.ts";
import { themeSample } from "../../model/theme-sample.ts";
import { t } from "../../text.ts";

const THEME = "design.theme";

function putTheme(args: Arguments): void {
	const name = requiredText(args, "theme");
	if (!isThemeName(name)) throw new Error(t("problem.no-theme", { name }));
	applyTheme(t("themes.menu"), (document) => withTheme(document, builtInTheme(name)));
}

export const commands: Commands = {
	[THEME]: { run: putTheme, disabled: () => isReadOnly() },
};

/** The items for what Press cannot do with themes yet. */
function laterItems(): MenuAction[] {
	const labels = [t("themes.reset"), t("themes.browse"), t("themes.save"), t("themes.set-default")];
	return labels.map((label) => ({ label, disabled: true }));
}

/** The Themes item of the Design menu, as the session's state has it now. */
export function themesAction(session: HeadlessSession, state: CommandState): MenuAction {
	const { plain } = commandActions(session, state);
	const item = (theme: ThemeName): MenuAction => ({
		...plain(THEME, t(`themes.theme-${theme}`)),
		// Drawn only once the menu is open.
		get picture() {
			return themeSample(readTheme(builtInTheme(theme)));
		},
		checked: currentDocument().looks.theme.name === theme,
		isChoice: true,
		run: () => void runCommand(session, THEME, { theme }),
	});
	return {
		...plain(THEME, t("themes.menu")),
		get submenu() {
			return [{ label: t("themes.built-in"), group: THEME_NAMES.map(item) }, ...laterItems()];
		},
	};
}
