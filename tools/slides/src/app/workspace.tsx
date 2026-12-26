import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, Match, Show, Switch } from "solid-js";
import { ClipboardKeys } from "../features/clipboard/index.ts";
import { NotesText } from "../features/notes/index.ts";
import { MasterEditor, MasterPane } from "../features/slide-master/index.ts";
import {
	hasNotesPane,
	hasTaskPane,
	NotesPageEditor,
	Outline,
	ReadingView,
} from "../features/views/index.ts";
import { ObjectText, SlideView } from "../features/workspace/index.ts";
import { WheelZoom } from "../features/zoom/index.ts";
import { view } from "../model/view.ts";
import { AccessibilityPane } from "./accessibility-pane.tsx";
import { AltTextPane } from "./alt-text-pane.tsx";
import { type ClipboardActions, EditorPane, type OrderActions } from "./editor-pane.tsx";
import { FormatShapePane, type PaneMenus } from "./format-shape-pane.tsx";
import type { MenuEntry } from "./menu-list.tsx";
import { ReadingOrderPane } from "./reading-order-pane.tsx";
import { SelectionPane } from "./selection-pane.tsx";
import { SlidesPane } from "./slides-pane.tsx";
import "./workspace.css";

/** The part of the window between the toolbars and the status bar, as the view that shows now lays it out, with the open task pane beside it. */
export function Workspace(props: {
	openware: Openware;
	session: HeadlessSession;
	/** What a right-click on a slide's picture offers. */
	slides: readonly MenuEntry[];
	/** What a right-click on the header of the section at a position offers. */
	section: (position: number) => readonly MenuEntry[];
	/** What the menu of text being edited offers for bullets and numbering. */
	lists: readonly MenuEntry[];
	order: OrderActions;
	/** What a right-click on a picture offers, and on any other object. */
	picture: readonly MenuEntry[];
	object: readonly MenuEntry[];
	/** What a right-click on a table's cell offers besides what one on any text does. */
	cell: readonly MenuEntry[];
	/** What a right-click on text offers for its link. */
	links: readonly MenuEntry[];
	/** Cut, Copy and Paste, which each menu starts with. */
	clipboard: ClipboardActions;
	/** What the Colour buttons of the Format Shape pane offer. */
	paints: PaneMenus;
	isDisabled: (command: string) => boolean;
	onFocusIn: (event: FocusEvent & { target: Element }) => void;
}) {
	const [region, setRegion] = createSignal<HTMLElement>();
	const slidesPane = (isSorter: boolean) => (
		<SlidesPane
			session={props.session}
			entries={[...Object.values(props.clipboard), ...props.slides]}
			sectionEntries={props.section}
			isDisabled={props.isDisabled}
			isSorter={isSorter}
		/>
	);
	return (
		<div
			ref={setRegion}
			class="slides-workspace"
			classList={{ "slides-workspace--with-pane": hasTaskPane() }}
			onFocusIn={(event) => props.onFocusIn(event)}
		>
			<Switch>
				<Match when={view() === "slide-sorter"}>
					<div class="slides-workspace__whole">{slidesPane(true)}</div>
				</Match>
				<Match when={view() === "notes-page"}>
					<div class="slides-workspace__whole">
						<NotesPageEditor
							slideView={SlideView}
							notes={() => <NotesText session={props.session} pageText={ObjectText} />}
						/>
					</div>
				</Match>
				<Match when={view() === "reading"}>
					<div class="slides-workspace__whole">
						<ReadingView session={props.session} slideView={SlideView} />
					</div>
				</Match>
				<Match when={view() === "slide-master"}>
					<MasterPane session={props.session} slideView={SlideView} />
					<MasterEditor slideView={SlideView} />
				</Match>
				<Match when={view() === "normal" || view() === "outline"}>
					<Show when={view() === "outline"} fallback={slidesPane(false)}>
						<Outline session={props.session} />
					</Show>
					<div class="slides-workspace__editor">
						<EditorPane
							openware={props.openware}
							session={props.session}
							clipboard={props.clipboard}
							lists={props.lists}
							picture={props.picture}
							object={props.object}
							cell={props.cell}
							links={props.links}
						/>
						<Show when={hasNotesPane()}>
							<NotesText session={props.session} />
						</Show>
					</div>
				</Match>
			</Switch>
			<WheelZoom session={props.session} region={region()} />
			<ClipboardKeys session={props.session} />
			<Show when={hasTaskPane()}>
				<FormatShapePane
					session={props.session}
					menus={props.paints}
					isDisabled={props.isDisabled}
				/>
				<SelectionPane session={props.session} order={props.order} isDisabled={props.isDisabled} />
				<AltTextPane session={props.session} />
				<AccessibilityPane session={props.session} isFixable={!props.isDisabled("object.select")} />
				<ReadingOrderPane session={props.session} isDisabled={props.isDisabled} />
			</Show>
		</div>
	);
}
