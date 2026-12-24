import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { SlideDragging } from "../features/slides/index.ts";
import { ThumbnailPane } from "../features/workspace/index.ts";
import { runCommand } from "../model/session.ts";
import { t } from "../text.ts";
import { ContextMenu } from "./context-menu.tsx";
import type { MenuEntry } from "./menu-list.tsx";
import { type Shortcut, Shortcuts } from "./shortcuts.tsx";

/** The commands that keys run on the selected slides while the pane has the focus. */
const KEYS: Readonly<Record<string, string>> = {
	"Ctrl+D": "slide.duplicate",
	Delete: "slide.delete",
	Backspace: "slide.delete",
	"Ctrl+Up": "slide.move-up",
	"Ctrl+Down": "slide.move-down",
	"Ctrl+Shift+Up": "slide.move-to-start",
	"Ctrl+Shift+Down": "slide.move-to-end",
};

/** The thumbnail pane, or the Slide Sorter, with its keys, its dragging and the menu, holding `entries`, that a right-click on a thumbnail opens. */
export function SlidesPane(props: {
	session: HeadlessSession;
	entries: readonly MenuEntry[];
	isDisabled: (command: string) => boolean;
	isSorter: boolean;
}) {
	let list: HTMLDivElement | undefined;
	const focus = () => list?.focus({ preventScroll: true });
	/** Runs a command, then puts the focus on the current slide, as its thumbnail may be a new one. */
	const run = (command: string, args = {}) => {
		runCommand(props.session, command, args);
		focus();
	};
	const keys = (): Shortcut[] =>
		Object.entries(KEYS).map(([shortcut, command]) => ({
			shortcut,
			disabled: props.isDisabled(command),
			run: () => run(command),
		}));
	/** Selects the slide a right-click falls on, unless it is selected. Gives whether it falls on one. */
	const pick = (target: Element) => {
		const option = target.closest("[role='option']");
		if (option === null || list === undefined) return false;
		const slide = [...list.querySelectorAll("[role='option']")].indexOf(option) + 1;
		if (option.getAttribute("aria-selected") !== "true") run("slide.select", { slide });
		return true;
	};
	return (
		<ContextMenu label={t("menu.slide")} entries={props.entries} opensAt={pick} onClose={focus}>
			<SlideDragging run={run}>
				<ThumbnailPane
					session={props.session}
					isSorter={props.isSorter}
					ref={(element) => {
						list = element;
					}}
				/>
			</SlideDragging>
			<Shortcuts actions={keys()} within={() => list} />
		</ContextMenu>
	);
}
