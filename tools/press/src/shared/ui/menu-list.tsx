import {
	createEffect,
	createSignal,
	createUniqueId,
	For,
	Index,
	type JSX,
	Match,
	onCleanup,
	onMount,
	Show,
	Switch,
} from "solid-js";
import { fontChoice, showFontSamples } from "../../model/font-choices.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { LineDrawing } from "../../model/shape-icon.ts";
import type { SketchedSheet } from "../../model/sketch-sheet.ts";
import { isPhone } from "../../model/touch.ts";
import { moveInRows } from "../move-in-rows.ts";
import { LineSample } from "./line-sample.tsx";
import { SheetMarks } from "./sheet-marks.tsx";
import "./menu-list.css";

/** How many sizes of a table stand in a row of their grid. */
const SIZES_IN_ROW = 10;

/** How many drawings stand in a row of a grid that does not tell. */
const DRAWN_IN_ROW = 8;

/** The items of a list that can be chosen, without those of its submenus. */
function itemsOf(list: HTMLElement): HTMLElement[] {
	const holders = [":scope", ":scope > .menu", ":scope > fieldset", ":scope > fieldset > .menu"];
	const items = holders.map((holder) => `${holder} > [role^='menuitem']:enabled`);
	return [...list.querySelectorAll<HTMLElement>(items.join())];
}

/** Puts a list beside its item in the window itself, as a list that scrolls would cut it off. */
function placeInWindow(list: HTMLElement, item: Element): void {
	const { left, right, top } = item.getBoundingClientRect();
	list.classList.add("menu__list--placed");
	const before = left - list.offsetWidth;
	const hasRoomAfter = right + list.offsetWidth <= document.documentElement.clientWidth;
	list.style.left = `${hasRoomAfter || before < 0 ? right : before}px`;
	list.style.top = `${top}px`;
}

/** Puts a submenu before its item where it has no room after it and has some there. */
function placeBefore(list: HTMLElement): void {
	if (list.getBoundingClientRect().right <= document.documentElement.clientWidth) return;
	list.classList.add("menu__list--before");
	if (list.getBoundingClientRect().left < 0) list.classList.remove("menu__list--before");
}

/** Moves a list that just opened back inside the window. It moves by its margins, as a translated list would keep the submenus placed in the window inside itself. */
function keepInWindow(list: HTMLElement, isSubmenu: boolean): void {
	list.classList.remove("menu__list--before", "menu__list--tall", "menu__list--placed");
	list.removeAttribute("style");
	const { clientWidth, clientHeight } = document.documentElement;
	if (list.offsetHeight > clientHeight) list.classList.add("menu__list--tall");
	const item = list.parentElement;
	if (item?.closest(".menu__list--tall")) placeInWindow(list, item);
	else if (isSubmenu) placeBefore(list);
	const { left, right, top, bottom } = list.getBoundingClientRect();
	const x = Math.min(left, Math.max(0, right - clientWidth));
	const y = Math.min(top, Math.max(0, bottom - clientHeight));
	if (x > 0 || y > 0) list.style.margin = `${-y}px ${x}px ${y}px ${-x}px`;
}

/** Keeps a list inside the window as its pictures load, which have no height before. Their loading tells only those who listen on the way down. */
function keepWithPictures(list: HTMLElement | undefined, isSubmenu: boolean): void {
	list?.addEventListener("load", () => keepInWindow(list, isSubmenu), { capture: true });
}

/** Focuses the item that the pointer moves on. A finger that moves scrolls the menu, and the focus would close what is open in it. */
function focusPointed(event: PointerEvent & { currentTarget: HTMLElement }): void {
	if (event.pointerType !== "touch") event.currentTarget.focus();
}

/** The names of fonts, each drawn in itself. */
function FontNames(props: { fonts: readonly string[] }) {
	onMount(() => void showFontSamples());
	return (
		<span class="menu-list__fonts" aria-hidden="true">
			<For each={props.fonts}>{(font) => <span style={fontChoice(font).sample}>{font}</span>}</For>
		</span>
	);
}

/** Names an action, its sample, detail and shortcut shown beside the name and left out of the accessible name. */
function ItemText(props: { action: MenuAction; detailId?: string }) {
	return (
		<>
			<Show when={props.action.picture}>
				{(picture) => <img class="menu-list__drawing" alt="" src={picture()} />}
			</Show>
			<Show when={props.action.sample}>
				{(sample) => (
					<span class="menu-list__sample" aria-hidden="true">
						<Show when={sample().image} fallback={sample().text}>
							{(image) => <img class="menu-list__picture" alt="" src={image()} />}
						</Show>
					</span>
				)}
			</Show>
			{props.action.label}
			<Show when={props.action.line}>
				{(line) => (
					<span class="menu-list__line">
						<LineSample style={line()} />
					</span>
				)}
			</Show>
			<Show when={props.action.fonts}>{(fonts) => <FontNames fonts={fonts()} />}</Show>
			<Show when={props.action.detail}>
				<span class="menu-list__detail" id={props.detailId} aria-hidden="true">
					{props.action.detail}
				</span>
			</Show>
			<Show when={props.action.shortcuts?.[0]}>
				{(shortcut) => (
					<span class="menu-list__shortcut" aria-hidden="true">
						{shortcut()}
					</span>
				)}
			</Show>
		</>
	);
}

interface ItemProps {
	readonly action: MenuAction;
	readonly onChoose: (action: MenuAction) => void;
}

/** What tells an item that switches something on and off, or is one of several choices, from a plain one. */
function itemRole({ checked, isChoice }: MenuAction) {
	if (checked === undefined) return { role: "menuitem" } as const;
	const role = isChoice ? "menuitemradio" : "menuitemcheckbox";
	return { role, "aria-checked": checked } as const;
}

/** Runs `onLeave` as the focus goes from an item and its menu to something else. */
function leaving(onLeave: () => void) {
	return ({ currentTarget, relatedTarget }: FocusEvent & { currentTarget: HTMLElement }) => {
		if (!(relatedTarget instanceof Node) || !currentTarget.contains(relatedTarget)) onLeave();
	};
}

/** The place of an item, on which a right-click opens a menu of what else the item offers. */
function OthersPlace(
	props: ItemProps & {
		class?: string;
		/** The item, given whether the menu covers it. */
		children: (isCovered: () => boolean) => JSX.Element;
	},
) {
	const [open, setOpen] = createSignal(false);
	let place: HTMLDivElement | undefined;
	const others = () => props.action.others ?? [];
	const onContextMenu = (event: MouseEvent) => {
		if (others().length === 0) return;
		event.preventDefault();
		event.stopPropagation();
		setOpen(true);
	};
	const close = () => {
		place?.querySelector("button")?.focus();
		setOpen(false);
	};
	return (
		<div
			ref={place}
			class={`menu ${props.class ?? ""}`}
			role="none"
			onContextMenu={onContextMenu}
			onFocusOut={leaving(() => setOpen(false))}
		>
			{props.children(open)}
			<Show when={others().length > 0}>
				<MenuList
					label={props.action.label}
					actions={others()}
					open={open()}
					onChoose={props.onChoose}
					onClose={close}
				/>
			</Show>
		</div>
	);
}

/** An item that shows its text. It takes the focus as the pointer moves on it, and not as a menu that scrolls brings it under a still one. */
function Item(props: ItemProps & { isCovered?: boolean }) {
	const detailId = createUniqueId();
	return (
		<button
			type="button"
			{...itemRole(props.action)}
			tabindex="-1"
			classList={{ "menu-list__drawn": props.action.picture !== undefined }}
			disabled={props.action.disabled}
			aria-describedby={props.action.detail === undefined ? undefined : detailId}
			aria-keyshortcuts={props.action.shortcuts?.join(" ").replaceAll("Ctrl", "Control")}
			onMouseDown={(event) => event.preventDefault()}
			onPointerMove={(event) => props.isCovered || focusPointed(event)}
			onClick={() => props.onChoose(props.action)}
		>
			<ItemText action={props.action} detailId={detailId} />
		</button>
	);
}

/** An item that shows as nothing but the colour it chooses, whose name its tooltip tells. */
function ColourItem(props: ItemProps) {
	return (
		<button
			type="button"
			role="menuitem"
			tabindex="-1"
			class="menu-list__colour"
			aria-label={props.action.label}
			title={props.action.label}
			style={{ "background-color": props.action.colour }}
			onMouseDown={(event) => event.preventDefault()}
			onClick={() => props.onChoose(props.action)}
		/>
	);
}

/** Items under the name of their group: colours in rows, others one below another. */
function ItemGroup(props: ItemProps) {
	return (
		<>
			<p class="menu-list__heading" aria-hidden="true">
				{props.action.label}
			</p>
			<fieldset
				class={props.action.group === undefined ? "menu-list__colours" : "menu-list__group"}
				aria-label={props.action.label}
			>
				<For each={props.action.colours}>
					{(colour) => <ColourItem action={colour} onChoose={props.onChoose} />}
				</For>
				<For each={props.action.group}>
					{(action) => (
						<Show
							when={action.others}
							fallback={<Item action={action} onChoose={props.onChoose} />}
						>
							<ItemWithOthers action={action} onChoose={props.onChoose} />
						</Show>
					)}
				</For>
			</fieldset>
		</>
	);
}

/** The sizes a table can have as a grid of its cells: the one pointed at lights those it inserts, and its name shows above. */
function SizeGrid(props: ItemProps) {
	const [lit, setLit] = createSignal<number>();
	const sizes = () => props.action.sizes ?? [];
	const isLit = (at: number) => {
		const corner = lit() ?? -1;
		const isAbove = Math.floor(at / SIZES_IN_ROW) <= Math.floor(corner / SIZES_IN_ROW);
		return isAbove && at % SIZES_IN_ROW <= corner % SIZES_IN_ROW;
	};
	return (
		<>
			<p class="menu-list__heading" aria-hidden="true">
				{sizes()[lit() ?? -1]?.label ?? props.action.label}
			</p>
			<fieldset
				class="menu-list__sizes"
				aria-label={props.action.label}
				onFocusOut={() => setLit(undefined)}
			>
				<Index each={sizes()}>
					{(size, at) => (
						<button
							type="button"
							role="menuitem"
							tabindex="-1"
							class="menu-list__size"
							classList={{ "menu-list__size--lit": isLit(at) }}
							aria-label={size().label}
							disabled={size().disabled}
							onMouseDown={(event) => event.preventDefault()}
							onPointerEnter={(event) => event.currentTarget.focus()}
							onFocus={() => setLit(at)}
							onClick={() => props.onChoose(size())}
						/>
					)}
				</Index>
			</fieldset>
		</>
	);
}

/** A line drawing in the colour of the text around it. */
function DrawingView(props: { drawing: LineDrawing }) {
	return (
		<svg class="menu-list__line-drawing" viewBox={props.drawing.box} aria-hidden="true">
			<For each={props.drawing.paths}>{(path) => <path d={path} />}</For>
		</svg>
	);
}

/** A picture in colours of what an item gives. */
function SketchView(props: { sketch: SketchedSheet }) {
	return (
		<svg
			class="menu-list__sketch"
			viewBox={`0 0 ${props.sketch.width} ${props.sketch.height}`}
			aria-hidden="true"
		>
			<SheetMarks marks={props.sketch.marks} />
		</svg>
	);
}

/** An item that shows as its drawing alone, whose name its tooltip tells. */
function DrawnItem(props: ItemProps & { onFocus: () => void }) {
	const leave = () => props.action.preview?.(false);
	onCleanup(leave);
	return (
		<OthersPlace {...props} class="menu-list__drawn-place">
			{(isCovered) => (
				<button
					type="button"
					{...itemRole(props.action)}
					tabindex="-1"
					class="menu-list__drawn-item"
					classList={{ "menu-list__drawn-item--sketch": props.action.sketch !== undefined }}
					aria-label={props.action.label}
					title={props.action.label}
					disabled={props.action.disabled}
					onMouseDown={(event) => event.preventDefault()}
					onPointerMove={(event) => isCovered() || focusPointed(event)}
					onPointerEnter={() => props.action.preview?.(true)}
					onPointerLeave={leave}
					onFocus={() => props.onFocus()}
					onClick={() => props.onChoose(props.action)}
				>
					<Show when={props.action.sketch}>{(sketch) => <SketchView sketch={sketch()} />}</Show>
					<Show when={props.action.drawing}>
						{(drawing) => <DrawingView drawing={drawing()} />}
					</Show>
				</button>
			)}
		</OthersPlace>
	);
}

/** Items that show as drawings in a grid, with the name of the one pointed at above. */
function DrawnGrid(props: ItemProps) {
	const [named, setNamed] = createSignal<string>();
	return (
		<>
			<p class="menu-list__heading" aria-hidden="true">
				{named() ?? props.action.label}
			</p>
			<fieldset
				class="menu-list__drawings"
				style={{ "--menu-list-drawn-in-row": props.action.drawnInRow ?? DRAWN_IN_ROW }}
				aria-label={props.action.label}
				onFocusOut={() => setNamed(undefined)}
			>
				<For each={props.action.drawn}>
					{(action) => (
						<DrawnItem
							action={action}
							onFocus={() => setNamed(action.label)}
							onChoose={props.onChoose}
						/>
					)}
				</For>
			</fieldset>
		</>
	);
}

/** An item that opens a submenu on a click, Enter, Right Arrow or hovering, until the focus leaves both. */
function SubmenuItem(props: ItemProps) {
	const [open, setOpen] = createSignal(false);
	let trigger: HTMLButtonElement | undefined;
	const close = () => {
		trigger?.focus();
		setOpen(false);
	};
	/** Opens the submenu. On a phone, where that lies under its item, a second tap closes it. */
	const onPress = () => setOpen(!isPhone() || !open());
	const onTriggerKey = (event: KeyboardEvent) => {
		if (event.key !== "ArrowRight") return;
		event.preventDefault();
		setOpen(true);
	};
	return (
		<div class="menu" role="none" onFocusOut={leaving(() => setOpen(false))}>
			<button
				ref={trigger}
				type="button"
				role="menuitem"
				tabindex="-1"
				disabled={props.action.disabled}
				aria-haspopup="menu"
				aria-expanded={open()}
				onMouseDown={(event) => event.preventDefault()}
				onPointerEnter={() => setOpen(true)}
				onKeyDown={onTriggerKey}
				onClick={onPress}
			>
				<ItemText action={props.action} />
			</button>
			<MenuList
				label={props.action.label}
				actions={props.action.submenu ?? []}
				open={open()}
				isSubmenu={true}
				onChoose={props.onChoose}
				onClose={close}
			/>
		</div>
	);
}

/** An item with a text that a right-click offers more on. */
function ItemWithOthers(props: ItemProps) {
	return (
		<OthersPlace {...props}>
			{(isCovered) => <Item {...props} isCovered={isCovered()} />}
		</OthersPlace>
	);
}

/** An action as what it is shows: an item, one with a submenu, or a group or grid of items. */
function Entry(props: ItemProps) {
	return (
		<Switch fallback={<Item action={props.action} onChoose={props.onChoose} />}>
			<Match when={props.action.submenu !== undefined}>
				<SubmenuItem action={props.action} onChoose={props.onChoose} />
			</Match>
			<Match when={props.action.others !== undefined}>
				<ItemWithOthers action={props.action} onChoose={props.onChoose} />
			</Match>
			<Match when={props.action.sizes !== undefined}>
				<SizeGrid action={props.action} onChoose={props.onChoose} />
			</Match>
			<Match when={props.action.drawn !== undefined}>
				<DrawnGrid action={props.action} onChoose={props.onChoose} />
			</Match>
			<Match when={(props.action.colours ?? props.action.group) !== undefined}>
				<ItemGroup action={props.action} onChoose={props.onChoose} />
			</Match>
		</Switch>
	);
}

/** A menu's list of actions, which takes the focus as it opens and closes on Escape. */
export function MenuList(props: {
	id?: string;
	label: string;
	actions: readonly MenuAction[];
	open: boolean;
	/** Whether Left Arrow closes it too. */
	isSubmenu?: boolean;
	onChoose: (action: MenuAction) => void;
	onClose: () => void;
}) {
	let list: HTMLDivElement | undefined;
	createEffect(() => {
		if (!props.open || list === undefined) return;
		keepInWindow(list, props.isSubmenu === true);
		(itemsOf(list)[0] ?? list).focus();
	});
	onMount(() => keepWithPictures(list, props.isSubmenu === true));
	const closingKeys = () => (props.isSubmenu ? ["Escape", "ArrowLeft"] : ["Escape"]);
	const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
		if (event.defaultPrevented) return;
		const hasMoved = moveInRows(itemsOf(event.currentTarget), event.key);
		if (!hasMoved && !closingKeys().includes(event.key)) return;
		if (!hasMoved) props.onClose();
		event.preventDefault();
	};
	return (
		<div
			ref={list}
			class="menu__list"
			role="menu"
			tabindex="-1"
			id={props.id}
			aria-label={props.label}
			hidden={!props.open}
			onKeyDown={onKeyDown}
		>
			<Show when={props.open}>
				<For each={props.actions}>
					{(action) => <Entry action={action} onChoose={props.onChoose} />}
				</For>
			</Show>
		</div>
	);
}
