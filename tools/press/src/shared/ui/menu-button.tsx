import { ChevronDown, type LucideProps } from "lucide-solid";
import {
	type Component,
	createSignal,
	createUniqueId,
	Match,
	onCleanup,
	onMount,
	Show,
	Switch,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import type { MenuAction } from "../../model/menu-action.ts";
import { focusDocument } from "../focus-document.ts";
import { MenuList } from "./menu-list.tsx";
import { Tooltip } from "./tooltip.tsx";
import "./menu-button.css";

interface MenuButtonProps {
	readonly label: string;
	readonly actions: readonly MenuAction[];
	readonly icon?: Component<LucideProps>;
	readonly isArrow?: boolean;
	readonly disabled?: boolean | undefined;
}

/** The button itself, showing its icon, an arrow or its name. */
function Trigger(props: {
	/** Takes the button once it is made. */
	onReady: (button: HTMLButtonElement) => void;
	look: MenuButtonProps;
	/** The id of the tooltip that describes it, if it has one. */
	tip: string | undefined;
	/** The id of the menu it opens. */
	menu: string;
	isOpen: boolean;
	onPress: () => void;
}) {
	const hasName = () => props.look.icon === undefined && !props.look.isArrow;
	return (
		<button
			ref={props.onReady}
			type="button"
			class="quiet menu-button"
			classList={{
				"menu-button--arrow": props.look.isArrow,
				"menu-button--icon": props.look.icon !== undefined,
			}}
			aria-label={hasName() ? undefined : props.look.label}
			aria-describedby={props.tip}
			title={props.look.isArrow ? props.look.label : undefined}
			disabled={props.look.disabled}
			aria-haspopup="menu"
			aria-expanded={props.isOpen}
			aria-controls={props.menu}
			onClick={() => props.onPress()}
		>
			<Switch fallback={props.look.label}>
				<Match when={props.look.icon}>
					{(icon) => <Dynamic component={icon()} size={20} strokeWidth={1.5} aria-hidden="true" />}
				</Match>
				<Match when={props.look.isArrow}>
					<ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
				</Match>
			</Switch>
		</button>
	);
}

/** Whether a press leaves the menu at `root` open until the click: in the menu bar that a phone opens, closing it would move the button that is pressed from under the finger. */
function waitsForClick({ type, target }: Event, root: HTMLElement | undefined): boolean {
	if (type !== "pointerdown" || !(target instanceof Element)) return false;
	return root !== undefined && target.closest(".menu-bar:popover-open")?.contains(root) === true;
}

/**
 * A button that opens a list of actions (the WAI-ARIA menu button): a menu of the menu bar, with
 * `icon` a toolbar's button showing that icon, or with `isArrow` the arrow beside one. Only the
 * first shows its name.
 */
export function MenuButton(props: MenuButtonProps) {
	const [open, setOpen] = createSignal(false);
	const id = createUniqueId();
	let root: HTMLDivElement | undefined;
	let trigger: HTMLButtonElement | undefined;

	const close = () => {
		setOpen(false);
		trigger?.focus();
	};
	const choose = (action: MenuAction) => {
		setOpen(false);
		// Before the action runs, as that may draw the menu anew without the item that was tapped.
		root?.closest<HTMLElement>(".menu-bar")?.hidePopover();
		focusDocument();
		action.run?.();
	};
	const onOutside = (event: Event) => {
		const isInside = root?.contains(event.target as Node);
		if (!isInside && !waitsForClick(event, root)) setOpen(false);
	};
	onMount(() => {
		const listening = new AbortController();
		const { signal } = listening;
		document.addEventListener("pointerdown", onOutside, { signal });
		document.addEventListener("click", onOutside, { signal });
		root?.closest(".menu-bar")?.addEventListener("toggle", () => setOpen(false), { signal });
		onCleanup(() => listening.abort());
	});

	const button = (tip?: string) => (
		<Trigger
			onReady={(made) => {
				trigger = made;
			}}
			look={props}
			tip={tip}
			menu={id}
			isOpen={open()}
			onPress={() => (open() ? close() : setOpen(true))}
		/>
	);

	return (
		<div
			ref={root}
			class="menu"
			role="none"
			onKeyDown={(event) => event.key === "Tab" && setOpen(false)}
		>
			<Show when={props.icon !== undefined} fallback={button()}>
				<Tooltip text={props.label} isCovered={open()}>
					{button}
				</Tooltip>
			</Show>
			<MenuList
				id={id}
				label={props.label}
				actions={props.actions}
				open={open()}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}
