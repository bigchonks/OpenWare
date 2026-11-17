import { createSignal, type JSX, Show } from "solid-js";
import { ApiError, type Connection, describeFailure, TIMED_OUT } from "../errors.ts";

type Step = "edit" | "confirm" | "pending";

interface ConfirmFormProps {
	id: string;
	reviewLabel: string;
	confirmLabel: string;
	summary: () => string;
	run: (reason: string) => Promise<string>;
	onDone: () => void;
	/** Where `run` sends its request, for error messages. */
	connection: () => Connection;
	/** Coordinator controls are published to the ledger with a reason; release controls are not. */
	needsReason?: boolean;
	/** What is wrong with the fields, if anything; the change is not offered for confirmation then. */
	validate?: () => string | null;
	/** Called as the confirmation is shown, to fix what `summary` describes and `run` will do. */
	onReview?: () => void;
	children?: JSX.Element;
}

export function ConfirmForm(props: ConfirmFormProps) {
	const [reason, setReason] = createSignal("");
	const [step, setStep] = createSignal<Step>("edit");
	const [error, setError] = createSignal<string | null>(null);
	const [done, setDone] = createSignal<string | null>(null);
	let confirmButton: HTMLButtonElement | undefined;
	let reviewButton: HTMLButtonElement | undefined;

	function review(event: SubmitEvent): void {
		event.preventDefault();
		const problem =
			props.validate?.() ??
			(props.needsReason !== false && reason().trim() === "" ? "A reason is required." : null);
		if (problem !== null) {
			setError(problem);
			return;
		}
		setError(null);
		setDone(null);
		props.onReview?.();
		setStep("confirm");
		queueMicrotask(() => confirmButton?.focus());
	}

	function cancel(): void {
		setStep("edit");
		queueMicrotask(() => reviewButton?.focus());
	}

	async function confirm(): Promise<void> {
		setStep("pending");
		try {
			setDone(await props.run(reason().trim()));
			setReason("");
			props.onDone();
		} catch (failure) {
			const message = describeFailure(failure, props.connection());
			if (failure instanceof ApiError && failure.status === TIMED_OUT) {
				setError(
					`${message} The change may still have been made: check the refreshed state before trying again.`,
				);
				props.onDone();
			} else {
				setError(message);
			}
		}
		setStep("edit");
		queueMicrotask(() => reviewButton?.focus());
	}

	return (
		<form class="confirm-form" onSubmit={review}>
			<fieldset class="confirm-form__fields" disabled={step() !== "edit"}>
				{props.children}
				<Show when={props.needsReason !== false}>
					<label class="field">
						<span>Reason (required)</span>
						<textarea
							name="reason"
							rows={2}
							required
							value={reason()}
							onInput={(event) => setReason(event.currentTarget.value)}
						/>
					</label>
				</Show>
			</fieldset>
			<Show
				when={step() !== "edit"}
				fallback={
					<div class="confirm-form__actions">
						<button type="submit" ref={reviewButton}>
							{props.reviewLabel}
						</button>
					</div>
				}
			>
				<div class="confirm-form__confirm">
					<p id={`${props.id}-summary`}>
						{props.summary()}
						{props.needsReason === false ? "" : ` Reason: ${reason().trim()}`}
					</p>
					<button
						type="button"
						class="danger"
						ref={confirmButton}
						aria-describedby={`${props.id}-summary`}
						disabled={step() === "pending"}
						onClick={() => void confirm()}
					>
						{step() === "pending" ? "Working..." : props.confirmLabel}
					</button>
					<button type="button" disabled={step() === "pending"} onClick={cancel}>
						Cancel
					</button>
				</div>
			</Show>
			<Show when={error()}>
				<p class="message message--error" role="alert">
					{error()}
				</p>
			</Show>
			<Show when={done()}>
				<p class="message message--ok" role="status">
					{done()}
				</p>
			</Show>
		</form>
	);
}
