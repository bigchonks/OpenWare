import { createEffect, createMemo, createSelector, For, type JSX, on } from "solid-js";
import { moveInRows } from "../move-in-rows.ts";
import "./symbol-grid.css";

/** Draws characters in the font they are chosen from. */
function drawnIn(font: string): JSX.CSSProperties {
	return { "font-family": `"${font}"` };
}

/** One of the characters, which shows alone where it goes by a name. */
function SymbolOption(props: {
	character: string;
	name: string | undefined;
	isChosen: boolean;
	/** Whether Tab goes to it. */
	isReached: boolean;
	onChoose: () => void;
	onAccept: () => void;
}) {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		props.onChoose();
		if (event.key === "Enter") props.onAccept();
	};
	return (
		<div
			role="option"
			class="symbol-grid__symbol"
			classList={{ "symbol-grid__symbol--named": props.name !== undefined }}
			data-symbol={props.character}
			aria-label={props.name}
			title={props.name}
			aria-selected={props.isChosen}
			tabIndex={props.isReached ? 0 : -1}
			onClick={() => props.onChoose()}
			onDblClick={() => props.onAccept()}
			onKeyDown={onKeyDown}
		>
			{props.name === undefined ? props.character : ""}
		</div>
	);
}

/** Characters to choose one of, which the arrow keys go through. */
export function SymbolGrid(props: {
	label: string;
	characters: readonly string[];
	chosen: string;
	/** The font that the characters are drawn in. */
	font: string;
	/** Whether it is only as high as its characters need. */
	isShort?: boolean;
	/** What a character is called, where it goes by more than itself. */
	nameOf?: (character: string) => string;
	/** The character to scroll to the top of the grid, each time it is given anew. */
	jump?: { readonly to: string } | undefined;
	onChoose: (character: string) => void;
	/** Enter or a double-click took the chosen character. */
	onAccept: () => void;
}) {
	let grid: HTMLDivElement | undefined;
	const isChosen = createSelector(() => props.chosen);
	/** The one character that Tab goes to: the chosen one, or the first where that is not among them. */
	const reached = createMemo(() =>
		props.characters.includes(props.chosen) ? props.chosen : props.characters[0],
	);
	// A dialog that opens with the grid shows it only once all effects have run, as a microtask finds it.
	const showChosen = (block: ScrollLogicalPosition) =>
		queueMicrotask(() => grid?.querySelector("[aria-selected='true']")?.scrollIntoView({ block }));
	createEffect(on([() => props.characters, () => props.chosen], () => showChosen("nearest")));
	createEffect(on([() => props.jump], ([jump]) => jump && showChosen("start"), { defer: true }));
	const onKeyDown = (event: KeyboardEvent) => {
		const options = [...(grid?.querySelectorAll<HTMLElement>("[role='option']") ?? [])];
		if (!moveInRows(options, event.key)) return;
		event.preventDefault();
		const focused = options.find((option) => option.matches(":focus"));
		props.onChoose(focused?.dataset.symbol ?? props.chosen);
	};
	return (
		<div
			ref={grid}
			class="symbol-grid"
			classList={{ "symbol-grid--short": props.isShort }}
			role="listbox"
			tabindex={-1}
			aria-label={props.label}
			style={drawnIn(props.font)}
			onKeyDown={onKeyDown}
		>
			<For each={props.characters}>
				{(character) => (
					<SymbolOption
						character={character}
						name={props.nameOf?.(character)}
						isChosen={isChosen(character)}
						isReached={reached() === character}
						onChoose={() => props.onChoose(character)}
						onAccept={props.onAccept}
					/>
				)}
			</For>
		</div>
	);
}
