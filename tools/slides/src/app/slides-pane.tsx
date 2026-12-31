import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { OthersMarks } from "../features/others/index.ts";
import { SectionDragging, SectionHeader } from "../features/sections/index.ts";
import { SlideDragging } from "../features/slides/index.ts";
import { ThumbnailPane } from "../features/workspace/index.ts";
import { runCommand } from "../model/session.ts";
import { sectionHeaders } from "../shared/section-headers.ts";
import { slidePosition } from "../shared/slide-position.ts";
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

/** The thumbnail pane, or the Slide Sorter, with its keys, its dragging and the menu, holding `entries`, that a right-click on a thumbnail opens, or `sectionEntries` one on the header of the section at a position. */
export function SlidesPane(props: {
	session: HeadlessSession;
	entries: readonly MenuEntry[];
	sectionEntries: (position: number) => readonly MenuEntry[];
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
	/** The position of the section whose header the last right-click fell on, or null after one on a slide. */
	const [section, setSection] = createSignal<number | null>(null);
	/** Notes the header, or selects the slide, that a right-click falls on, unless it is selected. Gives whether it falls on one. */
	const pick = (target: Element) => {
		const headers = sectionHeaders(list);
		const place = headers.findIndex((header) => header.contains(target));
		setSection(place === -1 ? null : place + 1);
		if (place !== -1) return true;
		const option = target.closest("[role='option']");
		if (option === null) return false;
		const slide = slidePosition(option);
		if (option.getAttribute("aria-selected") !== "true") run("slide.select", { slide });
		return true;
	};
	const entries = () => {
		const position = section();
		return position === null ? props.entries : props.sectionEntries(position);
	};
	return (
		<ContextMenu
			label={section() === null ? t("menu.slide") : t("section.title")}
			entries={entries()}
			opensAt={pick}
			onClose={focus}
		>
			<SectionDragging session={props.session}>
				<SlideDragging run={run}>
					<ThumbnailPane
						session={props.session}
						isSorter={props.isSorter}
						sectionHeader={SectionHeader}
						marks={OthersMarks}
						ref={(element) => {
							list = element;
						}}
					/>
				</SlideDragging>
			</SectionDragging>
			<Shortcuts actions={keys()} within={() => list} />
		</ContextMenu>
	);
}
