import { createEffect } from "solid-js";

/** A box to tick with its name after it. */
export function TickBox(props: {
	label: string;
	/** Whether it is ticked, or null where that differs among what it is for. */
	checked: boolean | null;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
}) {
	let box: HTMLInputElement | undefined;
	createEffect(() => {
		if (box !== undefined) box.indeterminate = props.checked === null;
	});
	return (
		<label>
			<input
				ref={box}
				type="checkbox"
				checked={props.checked === true}
				disabled={props.disabled}
				onChange={(event) => props.onChange(event.currentTarget.checked)}
			/>
			{props.label}
		</label>
	);
}
