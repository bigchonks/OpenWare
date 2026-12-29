import { createEffect, createSignal, For, type JSX, on, Show } from "solid-js";
import { type Swatch, SwatchGrid } from "../shared/ui/swatch-grid.tsx";
import { TableGrid } from "./table-grid.tsx";
import "./menu-list.css";

/** An action of the menus and toolbars. */
export interface MenuAction {
	readonly label: string;
	/** Its keys as menus show them, such as Ctrl+N or Alt+Left. */
	readonly shortcut?: string;
	readonly disabled?: boolean;
	/** For an action that switches something on or off, whether it is on now. */
	readonly checked?: boolean;
	/** Whether it is one of several choices, of which one is on, instead of switched by itself. */
	readonly isChoice?: boolean;
	/** Draws a picture before the action's name, such as the one of a layout. */
	picture?(): JSX.Element;
	/** What a right-click on it offers, for an action that can be done in more than one way. */
	readonly ways?: ActionWays;
	run(): void;
}

/** The ways to do an action, in a menu of their own. */
interface ActionWays {
	readonly label: string;
	readonly items: readonly MenuAction[];
}

/** An item that opens a menu of more actions beside it. */
export interface Submenu {
	readonly label: string;
	readonly disabled?: boolean;
	readonly items: readonly MenuEntry[];
}

/** Colours to choose one of, under their name. */
interface Colours {
	readonly label: string;
	readonly rows: readonly (readonly Swatch[])[];
}

/** A grid of table sizes to choose one of. */
interface TableSizes {
	insertTable(columns: number, rows: number): void;
}

/** What the items after it have in common. It cannot be chosen. */
interface Heading {
	readonly heading: string;
}

export type MenuEntry = MenuAction | Submenu | Colours | TableSizes | Heading;

/** The items of a menu that the focus moves between: those that can be chosen now, and the first of each group of colours or grid of sizes. */
function itemsOf(list: HTMLElement | undefined): HTMLElement[] {
	const item = "[role^='menuitem']:enabled";
	return [...(list?.children ?? [])].flatMap((part) => {
		const first = part.matches(item) ? part : part.querySelector(item);
		return first instanceof HTMLElement ? [first] : [];
	});
}

/** The place among a menu's items of the one that has the focus, or that leads the group that has it. */
function focusedItem(list: HTMLElement, items: readonly HTMLElement[]): number {
	const part = [...list.children].find((each) => each.contains(document.activeElement));
	return items.findIndex((item) => part?.contains(item));
}

/** Moves the focus among a menu's items on the arrow keys, Home and End. Gives whether the key is one of them. */
function moveFocus(list: HTMLElement, key: string): boolean {
	const items = itemsOf(list);
	const at = focusedItem(list, items);
	const targets: Readonly<Record<string, number>> = {
		ArrowDown: (at + 1) % items.length,
		ArrowUp: (Math.max(at, 0) - 1 + items.length) % items.length,
		Home: 0,
		End: items.length - 1,
	};
	const target = targets[key];
	if (target === undefined) return false;
	items[target]?.focus();
	return true;
}

/** What an item is to assistive technologies: one that switches something, or is one of several choices, also tells whether it is on. */
function itemRole({ checked, isChoice }: MenuAction) {
	if (checked === undefined) return { role: "menuitem" } as const;
	const role = isChoice ? "menuitemradio" : "menuitemcheckbox";
	return { role, "aria-checked": checked } as const;
}

/** A shortcut as ARIA writes it, such as Alt+ArrowLeft for Alt+Left. */
function ariaKeys(shortcut: string | undefined): string | undefined {
	return shortcut?.replace("Ctrl", "Control").replace(/(Left|Right|Up|Down)$/, "Arrow$1");
}

/** An item, its shortcut shown beside its name and left out of its accessible name. */
function ActionItem(props: { action: MenuAction; onChoose: (action: MenuAction) => void }) {
	return (
		<button
			type="button"
			class="menu-list__item"
			{...itemRole(props.action)}
			tabindex="-1"
			disabled={props.action.disabled}
			aria-keyshortcuts={ariaKeys(props.action.shortcut)}
			onClick={() => props.onChoose(props.action)}
		>
			{props.action.picture?.()}
			{props.action.label}
			<Show when={props.action.shortcut}>
				{(shortcut) => (
					<span class="menu-list__shortcut" aria-hidden="true">
						{shortcut()}
					</span>
				)}
			</Show>
		</button>
	);
}

/** An item that a right-click, or the keyboard's menu key, opens a menu on. */
function ActionWithWays(props: {
	action: MenuAction;
	ways: ActionWays;
	onChoose: (action: MenuAction) => void;
}) {
	const [place, setPlace] = createSignal<JSX.CSSProperties | null>(null);
	let item: HTMLDivElement | undefined;
	const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
		event.preventDefault();
		const box = event.currentTarget.getBoundingClientRect();
		setPlace({
			left: `${event.clientX - box.left}px`,
			right: "auto",
			top: `${event.clientY - box.top}px`,
		});
	};
	const close = () => {
		if (place() === null) return;
		setPlace(null);
		item?.querySelector("button")?.focus();
	};
	return (
		<div ref={item} class="menu" role="none" onContextMenu={open} onPointerLeave={close}>
			<ActionItem action={props.action} onChoose={props.onChoose} />
			<Show when={place()}>
				{(style) => (
					<MenuList
						label={props.ways.label}
						entries={props.ways.items}
						open
						isSubmenu
						style={style()}
						onChoose={props.onChoose}
						onClose={close}
					/>
				)}
			</Show>
		</div>
	);
}

/** An item that opens its submenu on Right Arrow, Enter, a click or hovering. A finger, which does not hover, closes it by another tap. */
function SubmenuItem(props: { submenu: Submenu; onChoose: (action: MenuAction) => void }) {
	const [open, setOpen] = createSignal(false);
	let trigger: HTMLButtonElement | undefined;
	let isHovered = false;
	const show = () => setOpen(!props.submenu.disabled);
	const close = () => {
		if (!open()) return;
		setOpen(false);
		trigger?.focus();
	};
	const enter = () => {
		isHovered = true;
		show();
	};
	const leave = () => {
		isHovered = false;
		close();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const isClosing = open() && ["Escape", "ArrowLeft"].includes(event.key);
		if (!isClosing && event.key !== "ArrowRight") return;
		event.preventDefault();
		// The menu that holds the item would close too.
		event.stopPropagation();
		if (isClosing) close();
		else show();
	};
	return (
		<div class="menu" role="none" onPointerEnter={enter} onPointerLeave={leave}>
			<button
				ref={trigger}
				type="button"
				role="menuitem"
				tabindex="-1"
				disabled={props.submenu.disabled}
				aria-haspopup="menu"
				aria-expanded={open()}
				onClick={() => (open() && !isHovered ? close() : show())}
				onKeyDown={onKeyDown}
			>
				{props.submenu.label}
			</button>
			<Show when={open()}>
				<MenuList
					label={props.submenu.label}
					entries={props.submenu.items}
					open
					isSubmenu
					onChoose={props.onChoose}
					onClose={close}
				/>
			</Show>
		</div>
	);
}

/** Colours to choose one of. */
function ColourItems(props: { colours: Colours; onChoose: (action: MenuAction) => void }) {
	return (
		<div class="menu-list__colours" role="none">
			<p class="menu-list__heading" aria-hidden="true">
				{props.colours.label}
			</p>
			<SwatchGrid
				label={props.colours.label}
				rows={props.colours.rows}
				isMenu
				onChoose={props.onChoose}
			/>
		</div>
	);
}

/** The sizes of table to choose one of. */
function SizeItems(props: { sizes: TableSizes; onChoose: (action: MenuAction) => void }) {
	return (
		<TableGrid
			onChoose={({ label, columns, rows }) =>
				props.onChoose({ label, run: () => props.sizes.insertTable(columns, rows) })
			}
		/>
	);
}

/** An item of a menu, or a heading of some: an action, a submenu, a group of colours, or a grid of table sizes. */
function MenuItem(props: { entry: MenuEntry; onChoose: (action: MenuAction) => void }) {
	const { entry } = props;
	if ("heading" in entry) {
		return (
			<p class="menu-list__heading menu-list__heading--items" aria-hidden="true">
				{entry.heading}
			</p>
		);
	}
	if ("rows" in entry) return <ColourItems colours={entry} onChoose={props.onChoose} />;
	if ("insertTable" in entry) return <SizeItems sizes={entry} onChoose={props.onChoose} />;
	if ("items" in entry) return <SubmenuItem submenu={entry} onChoose={props.onChoose} />;
	if (entry.ways !== undefined) {
		return <ActionWithWays action={entry} ways={entry.ways} onChoose={props.onChoose} />;
	}
	return <ActionItem action={entry} onChoose={props.onChoose} />;
}

/** Answers a key pressed in a menu: closes it on one of `closing`, or moves the focus among its items. */
function answerKey(
	event: KeyboardEvent & { currentTarget: HTMLElement },
	closing: readonly string[],
	close: () => void,
): void {
	const isClosing = closing.includes(event.key);
	if (!isClosing && !moveFocus(event.currentTarget, event.key)) return;
	// The menu that holds a submenu leaves the keys pressed in it alone.
	event.preventDefault();
	event.stopPropagation();
	if (isClosing) close();
}

/** Has a submenu open before its item where there is no room after it but there is before. */
function chooseSide(submenu: HTMLElement): void {
	const before = "menu__list--before";
	submenu.style.translate = "none";
	submenu.classList.remove(before);
	if (submenu.getBoundingClientRect().right <= document.documentElement.clientWidth) return;
	submenu.classList.add(before);
	if (submenu.getBoundingClientRect().left < 0) submenu.classList.remove(before);
}

/** Moves an open menu back into the window where it runs off its end or bottom. */
function keepInWindow(menu: HTMLElement): void {
	menu.style.translate = "none";
	const box = menu.getBoundingClientRect();
	const { clientWidth, clientHeight } = document.documentElement;
	const x = Math.min(0, clientWidth - box.right);
	const y = Math.max(-box.top, Math.min(0, clientHeight - box.bottom));
	menu.style.translate = `${x}px ${y}px`;
}

/**
 * The items of a menu, the first of which has the focus once it is open. The arrow keys, Home and
 * End move between them, and Escape closes the menu, or Left Arrow a submenu.
 */
export function MenuList(props: {
	id?: string;
	label: string;
	entries: readonly MenuEntry[];
	open: boolean;
	isSubmenu?: boolean;
	/** Where a menu that no button opens lies in the window. */
	style?: JSX.CSSProperties;
	onChoose: (action: MenuAction) => void;
	onClose: () => void;
}) {
	let list: HTMLDivElement | undefined;
	// Anew when a menu that no button opens is moved, as its style tells.
	createEffect(
		on([() => props.open, () => props.style], ([open, style]) => {
			if (!open || list === undefined) return;
			if (props.isSubmenu && style === undefined) chooseSide(list);
			keepInWindow(list);
		}),
	);
	createEffect(() => {
		if (props.open) itemsOf(list)[0]?.focus({ preventScroll: true });
	});
	const closing = () => (props.isSubmenu ? ["Escape", "ArrowLeft"] : ["Escape"]);
	return (
		<div
			ref={list}
			class="menu__list menu-list"
			role="menu"
			id={props.id}
			aria-label={props.label}
			hidden={!props.open}
			style={props.style}
			onKeyDown={(event) => answerKey(event, closing(), props.onClose)}
		>
			<For each={props.entries}>
				{(entry) => <MenuItem entry={entry} onChoose={props.onChoose} />}
			</For>
		</div>
	);
}
