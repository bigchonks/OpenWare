import type { AuditModelChange, ModelApi } from "../api.ts";

export interface ModelDraft {
	api: ModelApi;
	url: string;
	model: string;
	apiKey: string;
	/** JSON text; empty sends no settings. */
	settings: string;
}

export const STYLES: Record<
	ModelApi,
	{ label: string; name: string; placeholder: string; hint: string }
> = {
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

/** The settings as JSON, or what is wrong with them. */
function requestSettings(text: string): Record<string, unknown> | string {
	if (text.trim() === "") return {};
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return "The request settings are not valid JSON.";
	}
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
		return 'The request settings must be a JSON object, such as {"max_tokens": 16000}.';
	return parsed as Record<string, unknown>;
}

/** What a service is sent for the fields as they are, or what is wrong with them. */
export function modelChange(draft: ModelDraft): AuditModelChange | string {
	const model = draft.model.trim();
	const url = draft.url.trim();
	if (model === "") return "Enter the model name.";
	if (draft.api === "openai" && url === "")
		return "Enter the endpoint URL: the address before /chat/completions.";
	const settings = requestSettings(draft.settings);
	if (typeof settings === "string") return settings;
	return { api: draft.api, url, model, api_key: draft.apiKey.trim(), settings };
}

export type Update = <K extends keyof ModelDraft>(key: K) => (value: ModelDraft[K]) => void;

/** The fields of a model's endpoint. `id` keeps them apart from another form's on the page. */
export function ModelFields(props: {
	id: string;
	draft: ModelDraft;
	update: Update;
	keyHint: string;
	settingsHint: string;
}) {
	return (
		<>
			<label class="field">
				<span>Endpoint style</span>
				<select
					name={`${props.id}-api`}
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
					name={`${props.id}-url`}
					autocomplete="off"
					placeholder={STYLES[props.draft.api].placeholder}
					aria-describedby={`${props.id}-url-hint`}
					value={props.draft.url}
					onInput={(event) => props.update("url")(event.currentTarget.value)}
				/>
			</label>
			<p class="hint" id={`${props.id}-url-hint`}>
				{STYLES[props.draft.api].hint}
			</p>
			<label class="field">
				<span>Model</span>
				<input
					type="text"
					name={`${props.id}-name`}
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
					name={`${props.id}-key`}
					autocomplete="off"
					aria-describedby={`${props.id}-key-hint`}
					value={props.draft.apiKey}
					onInput={(event) => props.update("apiKey")(event.currentTarget.value)}
				/>
			</label>
			<p class="hint" id={`${props.id}-key-hint`}>
				{props.keyHint}
			</p>
			<label class="field">
				<span>Request settings (optional JSON)</span>
				<textarea
					name={`${props.id}-settings`}
					rows={3}
					aria-describedby={`${props.id}-settings-hint`}
					value={props.draft.settings}
					onInput={(event) => props.update("settings")(event.currentTarget.value)}
				/>
			</label>
			<p class="hint" id={`${props.id}-settings-hint`}>
				Merged into every request. {props.settingsHint}
			</p>
		</>
	);
}
