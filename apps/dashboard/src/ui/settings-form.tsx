import { createSignal } from "solid-js";
import { DEFAULT_COORDINATOR_URL, settings } from "../settings.ts";

export function SettingsForm() {
	const [url, setUrl] = createSignal(settings.url());
	const [token, setToken] = createSignal(settings.token());

	function submit(event: SubmitEvent): void {
		event.preventDefault();
		settings.save(url(), token());
	}

	return (
		<form class="settings" onSubmit={submit} aria-labelledby="settings-heading">
			<h2 id="settings-heading" class="visually-hidden">
				Connection settings
			</h2>
			<label class="field">
				<span>Coordinator URL</span>
				<input
					type="url"
					name="coordinator-url"
					placeholder={DEFAULT_COORDINATOR_URL}
					value={url()}
					onInput={(event) => setUrl(event.currentTarget.value)}
				/>
			</label>
			<label class="field">
				<span>Admin token</span>
				<input
					type="password"
					name="admin-token"
					autocomplete="off"
					value={token()}
					onInput={(event) => setToken(event.currentTarget.value)}
				/>
			</label>
			<button type="submit">Save and connect</button>
		</form>
	);
}
