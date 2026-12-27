import { createSignal, For, Show, untrack } from "solid-js";
import { ApiError, describeFailure, TIMED_OUT } from "../errors.ts";
import {
	type Assistant,
	type AssistantChange,
	removeAssistant,
	saveAssistant,
} from "../release-api.ts";
import { settings } from "../settings.ts";
import { ConfirmForm } from "./confirm-form.tsx";
import { type ModelDraft, ModelFields, modelChange, type Update } from "./model-fields.tsx";

const PRICES = {
	input: "Input price (US$ for a million tokens)",
	cached: "Cached input price (US$ for a million tokens)",
	output: "Output price (US$ for a million tokens)",
};
type Price = keyof typeof PRICES;
const ORDER = Object.keys(PRICES) as Price[];

export type AssistantDraft = ModelDraft & Record<Price, string>;

export function assistantDraft(saved: Assistant): AssistantDraft {
	const { prices } = saved;
	return {
		api: saved.api,
		url: saved.url,
		model: saved.model,
		apiKey: "",
		settings: Object.keys(saved.settings).length > 0 ? JSON.stringify(saved.settings, null, 2) : "",
		input: String(prices.input),
		cached: String(prices.cached),
		output: String(prices.output),
	};
}

/** What the release service is sent for the fields as they are, or what is wrong with them. */
export function assistantChange(draft: AssistantDraft): AssistantChange | string {
	const model = modelChange(draft);
	if (typeof model === "string") return model;
	const prices = { input: 0, cached: 0, output: 0 };
	for (const name of ORDER) {
		const value = draft[name].trim() === "" ? Number.NaN : Number(draft[name]);
		if (!Number.isFinite(value) || value < 0) return `Enter an amount for: ${PRICES[name]}.`;
		prices[name] = value;
	}
	return { ...model, prices };
}

export function describeAssistant(saved: Assistant): string {
	if (!saved.configured)
		return "The assistant is off. Enter the API key and save to switch it on for everyone who is signed in.";
	const key = saved.key_ending === "" ? "" : `, with the key ending in ${saved.key_ending}`;
	return `The assistant uses ${saved.model}${key}.`;
}

/** The model of the assistant on openware.app, and what it costs. */
export function AssistantSection(props: { saved: Assistant; onDone: () => void }) {
	const [draft, setDraft] = createSignal(assistantDraft(props.saved));
	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [done, setDone] = createSignal<string | null>(null);
	const update = (key: string) => (value: string) =>
		setDraft((previous) => ({ ...previous, [key]: value }));
	const keyHint = () =>
		props.saved.configured
			? "Leave it empty to keep the saved key. A different style or URL needs its key again."
			: "Sent only to this endpoint, and never shown again.";

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		setDone(null);
		const change = assistantChange(draft());
		setError(typeof change === "string" ? change : null);
		if (typeof change === "string") return;
		setPending(true);
		try {
			await saveAssistant(settings.releases(), change);
			update("apiKey")("");
			setDone("The model answered, and the assistant now uses it.");
			props.onDone();
		} catch (failure) {
			const message = describeFailure(failure, settings.releases());
			const timedOut = failure instanceof ApiError && failure.status === TIMED_OUT;
			setError(timedOut ? `${message} Check the refreshed state before trying again.` : message);
			if (timedOut) props.onDone();
		} finally {
			setPending(false);
		}
	}

	return (
		<>
			<p>{describeAssistant(props.saved)}</p>
			<details class="model-form" open={!untrack(() => props.saved.configured)}>
				<summary>{props.saved.configured ? "Change the model" : "Set a model"}</summary>
				<form class="confirm-form" aria-label="Assistant" onSubmit={(event) => void submit(event)}>
					<fieldset class="confirm-form__fields" disabled={pending()}>
						<ModelFields
							id="assistant"
							draft={draft()}
							update={update as unknown as Update}
							keyHint={keyHint()}
							settingsHint="A setting of null removes a field."
						/>
						<For each={ORDER}>
							{(name) => (
								<label class="field">
									<span>{PRICES[name]}</span>
									<input
										type="number"
										name={`assistant-${name}`}
										min="0"
										step="any"
										required
										value={draft()[name]}
										onInput={(event) => update(name)(event.currentTarget.value)}
									/>
								</label>
							)}
						</For>
						<p class="hint">
							The prices turn what the model used into credits: 1 credit is US$0.001. Set them to
							the most the provider charges.
						</p>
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
						id="remove-assistant"
						reviewLabel="Switch off"
						confirmLabel="Switch the assistant off"
						needsReason={false}
						summary={() =>
							"Nobody can use the assistant, and its API key is forgotten, until it is set again."
						}
						run={async () => {
							await removeAssistant(settings.releases());
							return "The assistant is off.";
						}}
						onDone={props.onDone}
						connection={settings.releases}
					/>
				</Show>
			</details>
		</>
	);
}
