import { createSignal } from "solid-js";
import { DEFAULT_COORDINATOR_URL, DEFAULT_RELEASE_URL, settings } from "../settings.ts";

function Field(props: {
	label: string;
	name: string;
	type: "url" | "password";
	value: string;
	placeholder?: string;
	onInput: (value: string) => void;
}) {
	return (
		<label class="field">
			<span>{props.label}</span>
			<input
				type={props.type}
				name={props.name}
				autocomplete="off"
				placeholder={props.placeholder}
				value={props.value}
				onInput={(event) => props.onInput(event.currentTarget.value)}
			/>
		</label>
	);
}

export function SettingsForm() {
	const [draft, setDraft] = createSignal(settings.values());
	const update = (key: keyof ReturnType<typeof settings.values>) => (value: string) =>
		setDraft((previous) => ({ ...previous, [key]: value }));

	function submit(event: SubmitEvent): void {
		event.preventDefault();
		settings.save(draft());
	}

	return (
		<form class="settings" onSubmit={submit} aria-labelledby="settings-heading">
			<h2 id="settings-heading">Connections</h2>
			<p>
				URLs are kept in this browser. Tokens are kept only for this tab and are sent only to owner
				endpoints.
			</p>
			<Field
				label="Coordinator URL"
				name="coordinator-url"
				type="url"
				placeholder={DEFAULT_COORDINATOR_URL}
				value={draft().coordinatorUrl}
				onInput={update("coordinatorUrl")}
			/>
			<Field
				label="Coordinator admin token"
				name="admin-token"
				type="password"
				value={draft().adminToken}
				onInput={update("adminToken")}
			/>
			<Field
				label="Release service URL"
				name="release-url"
				type="url"
				placeholder={DEFAULT_RELEASE_URL}
				value={draft().releaseUrl}
				onInput={update("releaseUrl")}
			/>
			<Field
				label="Release service token"
				name="release-token"
				type="password"
				value={draft().releaseToken}
				onInput={update("releaseToken")}
			/>
			<button type="submit">Save and connect</button>
		</form>
	);
}
