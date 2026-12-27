import { createSignal, Show, untrack } from "solid-js";
import { type AuditModel, removeAuditModel, saveAuditModel } from "../api.ts";
import { ApiError, describeFailure, TIMED_OUT } from "../errors.ts";
import { settings } from "../settings.ts";
import { ConfirmForm } from "./confirm-form.tsx";
import { type ModelDraft, ModelFields, modelChange, STYLES, type Update } from "./model-fields.tsx";

export function draftOf(saved: AuditModel): ModelDraft {
	const settingsText =
		Object.keys(saved.settings).length > 0 ? JSON.stringify(saved.settings, null, 2) : "";
	return {
		api: saved.api,
		url: saved.url,
		model: saved.configured ? saved.model : "",
		apiKey: "",
		settings: settingsText,
	};
}

export function describeAuditModel(saved: AuditModel): string {
	if (!saved.configured)
		return "No AI model is set, so no change is security reviewed: winners merge without the review, and changed tools wait for it before production.";
	const where =
		saved.url !== "" ? ` at ${saved.url}` : saved.api === "anthropic" ? " at Anthropic's API" : "";
	const key =
		saved.key_ending !== ""
			? `, with the key ending in ${saved.key_ending}`
			: saved.key_set
				? ", with a key"
				: ", without a key";
	return `Security reviews use ${saved.model} through the ${STYLES[saved.api].name} endpoint${where}${key}.`;
}

export function AuditModelSection(props: { saved: AuditModel; onDone: () => void }) {
	const [draft, setDraft] = createSignal(draftOf(props.saved));
	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [done, setDone] = createSignal<string | null>(null);
	const update: Update = (key) => (value) =>
		setDraft((previous) => ({ ...previous, [key]: value }));
	const keyHint = () => {
		if (!props.saved.key_set) return "Sent only to this endpoint, and never shown again.";
		const ending = props.saved.key_ending === "" ? "" : ` ending in ${props.saved.key_ending}`;
		return `Leave it empty to keep the saved key${ending}. A different style or URL needs its key again.`;
	};

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		setDone(null);
		const change = modelChange(draft());
		if (typeof change === "string") {
			setError(change);
			return;
		}
		setError(null);
		setPending(true);
		try {
			await saveAuditModel(settings.coordinator(), change);
			update("apiKey")("");
			setDone("The model answered, and the security reviews now use it.");
			props.onDone();
		} catch (failure) {
			const message = describeFailure(failure, settings.coordinator());
			const timedOut = failure instanceof ApiError && failure.status === TIMED_OUT;
			setError(timedOut ? `${message} Check the refreshed state before trying again.` : message);
			if (timedOut) props.onDone();
		} finally {
			setPending(false);
		}
	}

	return (
		<>
			<p>{describeAuditModel(props.saved)}</p>
			<details class="model-form" open={!untrack(() => props.saved.configured)}>
				<summary>{props.saved.configured ? "Change the model" : "Set a model"}</summary>
				<form class="confirm-form" aria-label="AI model" onSubmit={(event) => void submit(event)}>
					<fieldset class="confirm-form__fields" disabled={pending()}>
						<ModelFields
							id="model"
							draft={draft()}
							update={update}
							keyHint={keyHint()}
							settingsHint="The Anthropic style sends max_tokens 32000 and adaptive thinking unless a setting replaces them; a setting of null removes one."
						/>
					</fieldset>
					<div class="confirm-form__actions">
						<button type="submit" disabled={pending()}>
							{pending() ? "Checking the model..." : "Check and save"}
						</button>
					</div>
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
				<Show when={props.saved.configured}>
					<ConfirmForm
						id="remove-audit-model"
						reviewLabel="Remove model"
						confirmLabel="Remove AI model"
						needsReason={false}
						summary={() =>
							"Winners will merge without a security review, and changed tools will wait for theirs before production, until a model is set again."
						}
						run={async () => {
							await removeAuditModel(settings.coordinator());
							return "The AI model is removed.";
						}}
						onDone={props.onDone}
						connection={settings.coordinator}
					/>
				</Show>
			</details>
		</>
	);
}
