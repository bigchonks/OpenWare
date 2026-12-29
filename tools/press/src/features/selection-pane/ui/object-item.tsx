import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Eye, EyeOff } from "lucide-solid";
import { onMount, Show } from "solid-js";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { eyeAction, isItemSelected, type PaneItem } from "../state.ts";
import "./object-item.css";

/** The box that an object's name is typed in. Enter gives the name; Escape or leaving the box keeps the one that it has. */
function NameBox(props: {
	name: string;
	onRename: (name: string) => void;
	onKeepName: () => void;
	onLeave: () => void;
}) {
	let box: HTMLInputElement | undefined;
	onMount(() => {
		box?.focus();
		box?.select();
	});
	const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
		// The keys of the box are not those of the list around it.
		event.stopPropagation();
		if (event.key === "Enter") props.onRename(event.currentTarget.value);
		else if (event.key === "Escape") props.onKeepName();
	};
	return (
		<input
			ref={box}
			type="text"
			class="object-item__box"
			autocomplete="off"
			spellcheck={false}
			aria-label={t("selection-pane.name", { name: props.name })}
			value={props.name}
			onKeyDown={onKeyDown}
			onBlur={() => props.onLeave()}
			onPointerDown={(event) => event.stopPropagation()}
			onDblClick={(event) => event.stopPropagation()}
		/>
	);
}

/** An object of the list: its name, which selects it, and its eye, which shows or hides it unless it is in line with text. */
export function ObjectItem(props: {
	session: HeadlessSession;
	item: PaneItem;
	isRenaming: boolean;
	/** The side of it that a dragged object would be dropped at, if any. */
	dropSide: "before" | "after" | undefined;
	onSelect: (event: MouseEvent) => void;
	onRename: (name: string) => void;
	onKeepName: () => void;
	onLeave: () => void;
}) {
	const onClick = (event: MouseEvent) => {
		// The list follows the pointer itself; this is a click by key.
		if (event.detail === 0) props.onSelect(event);
	};
	return (
		<li
			class="object-item"
			classList={{
				"object-item--selected": isItemSelected(props.item),
				"object-item--hidden": props.item.isHidden,
				"object-item--before": props.dropSide === "before",
				"object-item--after": props.dropSide === "after",
			}}
			style={{ "--object-item-depth": props.item.depth }}
			aria-label={props.item.name}
		>
			<Show
				when={props.isRenaming}
				fallback={
					<button
						type="button"
						class="object-item__name"
						aria-pressed={isItemSelected(props.item)}
						onClick={onClick}
					>
						{props.item.name}
					</button>
				}
			>
				<NameBox
					name={props.item.name}
					onRename={props.onRename}
					onKeepName={props.onKeepName}
					onLeave={props.onLeave}
				/>
			</Show>
			<Show when={!props.item.isInLine}>
				<span
					class="object-item__eye"
					role="none"
					onPointerDown={(event) => event.stopPropagation()}
					onDblClick={(event) => event.stopPropagation()}
				>
					<IconButton
						name={props.item.isHidden ? t("selection-pane.show") : t("selection-pane.hide")}
						action={eyeAction(props.session, props.item)}
						icon={props.item.isHidden ? EyeOff : Eye}
					/>
				</span>
			</Show>
		</li>
	);
}
