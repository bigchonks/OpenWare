import { For, Show } from "solid-js";

/** The IDs a control can name: those that exist and those it is already on, each once, sorted. */
export function targetOptions(known: readonly string[], active: readonly string[]): string[] {
	return [...new Set([...known, ...active])].sort((a, b) => a.localeCompare(b));
}

/**
 * What is wrong with a control's target, if anything. With `options` the target must be one of
 * them, so a mistyped ID is never sent; without them any text is taken.
 */
export function targetProblem(
	target: string,
	options: readonly string[] | null,
	noun: string,
): string | null {
	if (target === "") return options === null ? `Enter a ${noun}.` : `Choose a ${noun}.`;
	if (options !== null && !options.includes(target)) return `${target} is not a known ${noun}.`;
	return null;
}

/** A control's target: chosen from `options` when they are known, typed otherwise. */
export function TargetField(props: {
	label: string;
	name: string;
	noun: string;
	value: string;
	options: readonly string[] | null;
	/** Shown under the typed field, to say why there is no list to choose from. */
	typedHint?: string | undefined;
	onChange: (value: string) => void;
}) {
	const hintId = () => `${props.name}-hint`;
	return (
		<Show
			when={props.options}
			fallback={
				<>
					<label class="field">
						<span>{props.label}</span>
						<input
							type="text"
							name={props.name}
							required
							autocomplete="off"
							aria-describedby={props.typedHint === undefined ? undefined : hintId()}
							value={props.value}
							onInput={(event) => props.onChange(event.currentTarget.value)}
						/>
					</label>
					<Show when={props.typedHint}>
						<p class="hint" id={hintId()}>
							{props.typedHint}
						</p>
					</Show>
				</>
			}
		>
			{(options) => (
				<label class="field">
					<span>{props.label}</span>
					<select
						name={props.name}
						required
						onChange={(event) => props.onChange(event.currentTarget.value)}
					>
						<option value="" selected={props.value === ""}>
							Choose a {props.noun}
						</option>
						<For each={options()}>
							{(option) => (
								<option value={option} selected={option === props.value}>
									{option}
								</option>
							)}
						</For>
					</select>
				</label>
			)}
		</Show>
	);
}
