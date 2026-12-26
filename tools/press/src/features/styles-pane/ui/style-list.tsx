import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { ChevronDown } from "lucide-solid";
import { createEffect, createMemo, createSignal, Index, Show } from "solid-js";
import { loadSampleFonts, styleSample } from "../../../model/style-look.ts";
import { styleOptions } from "../../../model/style-options.ts";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { PointerMenu } from "../../../shared/ui/pointer-menu.tsx";
import { t } from "../../../text.ts";
import { applyEntry, entryMarks, type PaneEntry, paneEntries, styleMenu } from "../state.ts";
import "./style-list.css";

/** What an entry shows: its name, drawn in the style where that is asked for, its marks and the arrow of its menu, which a right-click opens too. */
function EntryText(props: { entry: PaneEntry; onOpenMenu: (event: MouseEvent) => void }) {
	const sample = () => {
		const { style } = props.entry;
		return style !== undefined && styleOptions().showPreview ? styleSample(style) : undefined;
	};
	const openMenu = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
		if (event.button === 0) props.onOpenMenu(event);
	};
	return (
		<>
			<span
				class="style-list__name"
				classList={{ "style-list__name--paper": sample() !== undefined }}
				style={sample()}
			>
				{props.entry.label}
			</span>
			<span class="style-list__marks" aria-hidden="true">
				{entryMarks(props.entry)}
			</span>
			<Show when={props.entry.style} fallback={<span class="style-list__arrow" />}>
				<span class="style-list__arrow" aria-hidden="true" onMouseDown={openMenu}>
					<ChevronDown size={16} strokeWidth={1.5} />
				</span>
			</Show>
		</>
	);
}

/** A point of the window, in CSS pixels. */
interface Point {
	readonly x: number;
	readonly y: number;
}

/** An entry of the list, the cursor's style selected. */
function StyleOption(props: {
	id: string;
	entry: PaneEntry;
	/** Whether the arrow keys are on it. */
	isActive: boolean;
	isChosen: boolean;
	onChoose: () => void;
	onOpenMenu: (at: Point) => void;
}) {
	return (
		<ListOption
			id={props.id}
			class={`style-list__style ${props.isActive ? "style-list__style--active" : ""}`}
			isActive={props.isActive}
			isSelected={props.isChosen}
			onChoose={props.onChoose}
		>
			<EntryText
				entry={props.entry}
				onOpenMenu={({ clientX, clientY }) => props.onOpenMenu({ x: clientX, y: clientY })}
			/>
		</ListOption>
	);
}

/** The menu of a style in the list, and where it is open. */
interface OpenMenu {
	readonly entry: PaneEntry;
	readonly at: Point;
}

function menuActions(session: HeadlessSession, entry: PaneEntry | undefined) {
	return entry?.style === undefined ? [] : styleMenu(session, entry.style);
}

/** What a right-click or the menu key on the list opens a menu for: the number of an option and the point it opens at. */
function menuPlace(event: MouseEvent, options: readonly Element[], active: number) {
	const pressed = options.findIndex((option) => option.contains(event.target as Node));
	if (pressed >= 0) return { index: pressed, at: { x: event.clientX, y: event.clientY } };
	// The menu key asks for it on the list, which keeps the focus, and gets it under the active option.
	const box = options[active]?.getBoundingClientRect();
	return box && { index: active, at: { x: box.left, y: box.bottom } };
}

/** The options of the pane's list. Loads the fonts that their names are drawn in while they show those. */
function StyleOptionList(props: {
	entries: readonly PaneEntry[];
	chosen: number;
	active: number;
	onMove: (index: number) => void;
	onChoose: (index: number) => void;
	onOpenMenu: (index: number, at: Point) => void;
}) {
	createEffect(() => {
		if (!styleOptions().showPreview) return;
		void loadSampleFonts(props.entries.flatMap(({ style }) => style ?? []));
	});
	return (
		<LabelledList
			label={t("styles-pane.list")}
			labelClass="style-list__label"
			class="style-list__styles"
			count={props.entries.length}
			at={props.active}
			onMove={props.onMove}
		>
			{(optionId) => (
				<Index each={props.entries}>
					{(entry, index) => (
						<StyleOption
							id={optionId(index)}
							entry={entry()}
							isActive={index === props.active}
							isChosen={index === props.chosen}
							onChoose={() => props.onChoose(index)}
							onOpenMenu={(at) => props.onOpenMenu(index, at)}
						/>
					)}
				</Index>
			)}
		</LabelledList>
	);
}

/** The styles that the pane lists. A click or Enter applies one, and a right-click, its arrow or the menu key opens its menu. */
export function StyleList(props: { session: HeadlessSession; styleBox: string }) {
	const entries = createMemo(paneEntries);
	const chosen = createMemo(() =>
		entries().findIndex(({ style }) => style?.name === props.styleBox),
	);
	const [active, setActive] = createSignal(-1);
	const [menu, setMenu] = createSignal<OpenMenu | null>(null);
	let holder: HTMLDivElement | undefined;
	createEffect(() => setActive(chosen()));
	const apply = (index: number) => {
		const entry = entries()[index];
		if (entry !== undefined) applyEntry(props.session, entry);
	};
	const openMenu = (index: number, at: Point) => {
		const entry = entries()[index];
		setActive(index);
		if (entry?.style !== undefined) setMenu({ entry, at });
	};
	const onContextMenu = (event: MouseEvent) => {
		event.preventDefault();
		const options = [...(holder?.querySelectorAll("[role='option']") ?? [])];
		const place = menuPlace(event, options, active());
		if (place !== undefined) openMenu(place.index, place.at);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter") return;
		event.preventDefault();
		apply(active());
	};
	return (
		<>
			<div
				ref={holder}
				class="style-list"
				role="none"
				onContextMenu={onContextMenu}
				onKeyDown={onKeyDown}
			>
				<StyleOptionList
					entries={entries()}
					chosen={chosen()}
					active={active()}
					onMove={setActive}
					onChoose={apply}
					onOpenMenu={openMenu}
				/>
			</div>
			<PointerMenu
				label={menu()?.entry.label ?? ""}
				at={menu()?.at ?? null}
				actions={menuActions(props.session, menu()?.entry)}
				onClose={() => setMenu(null)}
				onLeave={() => holder?.querySelector<HTMLElement>("[role='listbox']")?.focus()}
			/>
		</>
	);
}
