import { ChevronDown, type LucideProps } from "lucide-solid";
import {
	type Component,
	createSignal,
	createUniqueId,
	type JSX,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { Tooltip } from "../shared/ui/tooltip.tsx";
import "./popup-button.css";

/** What a popup's button shows: its icon, or its name without one, then the arrow it may have. */
function ButtonFace(props: {
	label: string;
	icon: Component<LucideProps> | undefined;
	hasArrow: boolean | undefined;
}) {
	return (
		<>
			<Show when={props.icon} fallback={props.label}>
				{(icon) => (
					<Dynamic
						component={icon()}
						size={props.hasArrow ? 20 : 16}
						strokeWidth={1.5}
						aria-hidden="true"
					/>
				)}
			</Show>
			<Show when={props.hasArrow}>
				<ChevronDown size={12} strokeWidth={1.5} aria-hidden="true" />
			</Show>
		</>
	);
}

/** Closes an open popup on Tab or F6, which move the focus on by themselves, or on Escape, where `close` puts it back on the button. */
function closeOnKey(event: KeyboardEvent, leave: () => void, close: () => void): void {
	if (event.key === "Tab" || event.key === "F6") leave();
	if (event.key !== "Escape") return;
	event.preventDefault();
	close();
}

/** The menu bar while a phone's Menu button has it open, where each menu opens in place. */
const OPEN_MENU_BAR = ".menu-bar:popover-open";

/** Calls `close` on a press outside of `root`, for as long as the component calling this is shown. */
function closeOutside(root: () => Element | undefined, close: () => void): void {
	const answer = (event: Event) => {
		const pressed = event.target as Node;
		// Closed on the press, a menu of the open bar would move the button under the finger away from it.
		const isInBar = root()?.closest(OPEN_MENU_BAR)?.contains(pressed) ?? false;
		const closing = isInBar ? "click" : "pointerdown";
		if (event.type === closing && !root()?.contains(pressed)) close();
	};
	onMount(() => {
		document.addEventListener("pointerdown", answer);
		document.addEventListener("click", answer);
	});
	onCleanup(() => {
		document.removeEventListener("pointerdown", answer);
		document.removeEventListener("click", answer);
	});
}

/** A button of the menu bar, or with `icon` of a toolbar, that opens a menu or a list under it. */
export function PopupButton(props: {
	label: string;
	/** What it opens. */
	popup: "menu" | "listbox";
	icon?: Component<LucideProps> | undefined;
	/** Whether an arrow follows the icon or name, for a button outside the menu bar that does no more than open its popup. */
	hasArrow?: boolean | undefined;
	disabled?: boolean | undefined;
	/** Makes what it opens, which has the element id given. `close` closes it and puts the focus back on the button. */
	children: (id: string, close: () => void) => JSX.Element;
}) {
	const [open, setOpen] = createSignal(false);
	const id = createUniqueId();
	let root: HTMLDivElement | undefined;
	let trigger: HTMLButtonElement | undefined;

	const close = () => {
		setOpen(false);
		trigger?.focus();
	};
	const show = () => {
		// Not every browser focuses a clicked button, and a menu whose items are all disabled leaves the focus here.
		trigger?.focus();
		setOpen(true);
		if (root?.closest(OPEN_MENU_BAR)) root.scrollIntoView({ block: "nearest" });
	};
	closeOutside(
		() => root,
		() => setOpen(false),
	);

	const button = (own: JSX.ButtonHTMLAttributes<HTMLButtonElement>) => (
		<button
			ref={trigger}
			type="button"
			disabled={props.disabled}
			aria-haspopup={props.popup}
			aria-expanded={open()}
			aria-controls={open() ? id : undefined}
			onClick={() => (open() ? close() : show())}
			{...own}
		>
			<ButtonFace label={props.label} icon={props.icon} hasArrow={props.hasArrow} />
		</button>
	);
	return (
		<div
			ref={root}
			class="menu"
			role="none"
			onKeyDown={(event) => open() && closeOnKey(event, () => setOpen(false), close)}
		>
			<Show
				when={props.icon}
				fallback={button({ class: `popup-button ${props.hasArrow ? "" : "quiet"}` })}
			>
				<Tooltip text={props.label}>
					{(tip) =>
						button({
							class: `icon-button__control popup-button popup-button--${props.hasArrow ? "icon" : "arrow"}`,
							"aria-label": props.label,
							"aria-describedby": tip,
						})
					}
				</Tooltip>
			</Show>
			<Show when={open()}>{props.children(id, close)}</Show>
		</div>
	);
}
