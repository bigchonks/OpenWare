import { createSignal, Show } from "solid-js";
import {
	type AuditModel,
	type AuditModelChange,
	type ModelApi,
	removeAuditModel,
	saveAuditModel,
} from "../api.ts";
import { ApiError, describeFailure, TIMED_OUT } from "../errors.ts";
import { settings } from "../settings.ts";
import { ConfirmForm } from "./confirm-form.tsx";

export interface AuditModelDraft {
	api: ModelApi;
	url: string;
	model: string;
	apiKey: string;
	/** JSON text; empty sends no settings. */
	settings: string;
}

const STYLES: Record<ModelApi, { label: string; name: string; placeholder: string; hint: string }> =
	{
		openai: {
			label: "OpenAI-compatible (chat completions)",
			name: "OpenAI-compatible",
			placeholder: "https://api.openai.com/v1",
			hint: "The address before /chat/completions.",
		},
		anthropic: {
			label: "Anthropic-compatible (Messages API)",
			name: "Anthropic-compatible",
			placeholder: "Empty for Anthropic's API",
			hint: "The address before /v1/messages. Leave it empty for Anthropic's own API.",
		},
	};

export function draftOf(saved: AuditModel): AuditModelDraft {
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

/** What the coordinator is sent for the fields as they are, or what is wrong with them. */
export function auditModelChange(draft: AuditModelDraft): AuditModelChange | string {
	const model = draft.model.trim();
	const url = draft.url.trim();
	if (model === "") return "Enter the model name.";
	if (draft.api === "openai" && url === "")
		return "Enter the endpoint URL: the address before /chat/completions.";
	let parsed: unknown = {};
	if (draft.settings.trim() !== "") {
		try {
			parsed = JSON.parse(draft.settings);
		} catch {
			return "The request settings are not valid JSON.";
		}
	}
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
		return 'The request settings must be a JSON object, such as {"max_tokens": 16000}.';
	return {
		api: draft.api,
		url,
		model,
		api_key: draft.apiKey.trim(),
		settings: parsed as Record<string, unknown>,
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

type Update = <K extends keyof AuditModelDraft>(key: K) => (value: AuditModelDraft[K]) => void;

function ModelFields(props: { draft: AuditModelDraft; update: Update; keyHint: string }) {
	return (
		<>
			<label class="field">
				<span>Endpoint style</span>
				<select
					name="model-api"
					value={props.draft.api}
					onChange={(event) => props.update("api")(event.currentTarget.value as ModelApi)}
				>
					<option value="openai">{STYLES.openai.label}</option>
					<option value="anthropic">{STYLES.anthropic.label}</option>
				</select>
			</label>
			<label class="field">
				<span>Endpoint URL</span>
				<input
					type="url"
					name="model-url"
					autocomplete="off"
					placeholder={STYLES[props.draft.api].placeholder}
					aria-describedby="model-url-hint"
					value={props.draft.url}
					onInput={(event) => props.update("url")(event.currentTarget.value)}
				/>
			</label>
			<p class="hint" id="model-url-hint">
				{STYLES[props.draft.api].hint}
			</p>
			<label class="field">
				<span>Model</span>
				<input
					type="text"
					name="model-name"
					required
					autocomplete="off"
					value={props.draft.model}
					onInput={(event) => props.update("model")(event.currentTarget.value)}
				/>
			</label>
			<label class="field">
				<span>API key</span>
				<input
					type="password"
					name="model-key"
					autocomplete="off"
					aria-describedby="model-key-hint"
					value={props.draft.apiKey}
					onInput={(event) => props.update("apiKey")(event.currentTarget.value)}
				/>
			</label>
			<p class="hint" id="model-key-hint">
				{props.keyHint}
			</p>
			<label class="field">
				<span>Request settings (optional JSON)</span>
				<textarea
					name="model-settings"
					rows={3}
					aria-describedby="model-settings-hint"
					value={props.draft.settings}
					onInput={(event) => props.update("settings")(event.currentTarget.value)}
				/>
			</label>
			<p class="hint" id="model-settings-hint">
				Merged into every request. The Anthropic style sends max_tokens 32000 and adaptive thinking
				unless a setting replaces them; a setting of null removes one.
			</p>
		</>
	);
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
		const change = auditModelChange(draft());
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
			<form class="confirm-form" aria-label="AI model" onSubmit={(event) => void submit(event)}>
				<fieldset class="confirm-form__fields" disabled={pending()}>
					<ModelFields draft={draft()} update={update} keyHint={keyHint()} />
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
		</>
	);
}
