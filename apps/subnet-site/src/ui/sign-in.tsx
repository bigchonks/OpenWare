import { createSignal, onMount, Show } from "solid-js";
import { getOwnerSession } from "../api.ts";
import { ApiError, describeFailure } from "../errors.ts";
import { settings } from "../settings.ts";

/** Signs the owner in with one key. A key kept from an earlier visit is tried at once. */
export function SignIn() {
	const earlier = settings.stored();
	const [key, setKey] = createSignal(earlier?.key ?? "");
	const [onDevice, setOnDevice] = createSignal(earlier?.onDevice ?? true);
	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	async function signIn(): Promise<void> {
		const ownerKey = key().trim();
		if (ownerKey === "") return;
		const connection = { ...settings.coordinator(), token: ownerKey };
		setError(null);
		setPending(true);
		try {
			const session = await getOwnerSession(connection);
			settings.start({ ownerKey, releaseToken: session.release_token }, onDevice());
		} catch (failure) {
			const wrong = failure instanceof ApiError && failure.status === 401;
			if (wrong) settings.signOut();
			setError(wrong ? "That is not the owner key." : describeFailure(failure, connection));
		} finally {
			setPending(false);
		}
	}

	onMount(() => void signIn());

	return (
		<form
			class="sign-in"
			aria-labelledby="sign-in-heading"
			onSubmit={(event) => {
				event.preventDefault();
				void signIn();
			}}
		>
			<h1 id="sign-in-heading">Owner</h1>
			{/* Lets a password manager save the key under a name. */}
			<input type="text" name="username" value="owner" autocomplete="username" hidden />
			<label class="field">
				<span>Owner key</span>
				<input
					type="password"
					name="owner-key"
					autocomplete="current-password"
					required
					aria-describedby="owner-key-hint"
					disabled={pending()}
					value={key()}
					onInput={(event) => setKey(event.currentTarget.value)}
				/>
			</label>
			<p class="hint" id="owner-key-hint">
				The coordinator's admin token.
			</p>
			<label class="field field--inline">
				<input
					type="checkbox"
					checked={onDevice()}
					onChange={(event) => setOnDevice(event.currentTarget.checked)}
				/>
				<span>Stay signed in on this device</span>
			</label>
			<button type="submit" disabled={pending()}>
				{pending() ? "Signing in..." : "Sign in"}
			</button>
			<Show when={error()}>
				<p class="message message--error" role="alert">
					{error()}
				</p>
			</Show>
		</form>
	);
}
