import { createSignal, type JSX, Show } from "solid-js";
import { ApiError } from "../../services/api.ts";

/** A line of an account card: what it is about, its button, and the form the button opens. */
export function Row(props: {
	icon: JSX.Element;
	name: string;
	meta: string;
	action?: JSX.Element;
	children?: JSX.Element;
}) {
	return (
		<li class="key-row method-row">
			<span class="icon-chip">{props.icon}</span>
			<span class="key-row__text">
				<span class="key-row__name">{props.name}</span>
				<span class="key-row__meta">{props.meta}</span>
			</span>
			{props.action}
			{props.children}
		</li>
	);
}

/** One of the card's forms. It runs one step at a time and shows that step's failure itself. */
export function useSteps() {
	const [busy, setBusy] = createSignal(false);
	const [failure, setFailure] = createSignal<ApiError | null>(null);
	const run = async (step: () => Promise<void>) => {
		if (busy()) return;
		setBusy(true);
		setFailure(null);
		try {
			await step();
		} catch (error) {
			setFailure(
				error instanceof ApiError ? error : new ApiError(0, "INTERNAL", "Something went wrong"),
			);
		} finally {
			setBusy(false);
		}
	};
	return { busy, failure, run };
}

export function FormButtons(props: {
	busy: boolean;
	danger?: boolean;
	label: string;
	disabled: boolean;
	onCancel: () => void;
}) {
	return (
		<span class="method-form__buttons">
			<button
				type="submit"
				class={`button ${props.danger === true ? "button--danger" : "button--primary"}`}
				disabled={props.disabled}
				aria-disabled={props.busy}
			>
				<Show when={props.busy}>
					<span class="spinner" aria-hidden="true" />
				</Show>
				{props.label}
			</button>
			<button type="button" class="button button--secondary" onClick={() => props.onCancel()}>
				Cancel
			</button>
		</span>
	);
}
