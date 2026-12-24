import { createSignal, For, Show } from "solid-js";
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

const AMOUNTS = {
	person: { label: "Daily limit for each person (US$)", part: "limits", key: "person" },
	everyone: { label: "Daily limit for everyone together (US$)", part: "limits", key: "everyone" },
	input: { label: "Input price (US$ for a million tokens)", part: "prices", key: "input" },
	cached: { label: "Cached input price (US$ for a million tokens)", part: "prices", key: "cached" },
	output: { label: "Output price (US$ for a million tokens)", part: "prices", key: "output" },
} as const;
type Amount = keyof typeof AMOUNTS;
const ORDER = Object.keys(AMOUNTS) as Amount[];

export type AssistantDraft = ModelDraft & Record<Amount, string>;

export function assistantDraft(saved: Assistant): AssistantDraft {
	const { limits, prices } = saved;
	return {
		api: saved.api,
		url: saved.url,
		model: saved.model,
		apiKey: "",
		settings: Object.keys(saved.settings).length > 0 ? JSON.stringify(saved.settings, null, 2) : "",
		person: String(limits.person),
		everyone: String(limits.everyone),
		input: String(prices.input),
		cached: String(prices.cached),
		output: String(prices.output),
	};
}

/** What the release service is sent for the fields as they are, or what is wrong with them. */
export function assistantChange(draft: AssistantDraft): AssistantChange | string {
	const model = modelChange(draft);
	if (typeof model === "string") return model;
	const amounts = { limits: {}, prices: {} } as Record<string, Record<string, number>>;
	for (const amount of ORDER) {
		const { label, part, key } = AMOUNTS[amount];
		const value = draft[amount].trim() === "" ? Number.NaN : Number(draft[amount]);
		if (!Number.isFinite(value) || value < 0) return `Enter an amount for: ${label}.`;
		(amounts[part] as Record<string, number>)[key] = value;
	}
	return { ...model, ...(amounts as Pick<AssistantChange, "limits" | "prices">) };
}

export function describeAssistant(saved: Assistant): string {
	if (!saved.configured)
		return "The assistant is off. Enter the API key and save to switch it on for everyone who is signed in.";
	const key = saved.key_ending === "" ? "" : `, with the key ending in ${saved.key_ending}`;
	return `The assistant uses ${saved.model}${key}. Each person can spend US$${saved.limits.person} a day, and everyone together US$${saved.limits.everyone}.`;
}

/** The model and the spending of the assistant on openware.app. */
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
						{(amount) => (
							<label class="field">
								<span>{AMOUNTS[amount].label}</span>
								<input
									type="number"
									name={`assistant-${amount}`}
									min="0"
									step="any"
									required
									value={draft()[amount]}
									onInput={(event) => update(amount)(event.currentTarget.value)}
								/>
							</label>
						)}
					</For>
					<p class="hint">
						The limits are counted with these prices, so set them to the most the provider charges.
						A day starts at midnight UTC.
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
		</>
	);
}
