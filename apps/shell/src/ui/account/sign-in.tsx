import { createSignal, Show } from "solid-js";
import { account } from "../../services/account.ts";
import { ApiError } from "../../services/api.ts";
import { AlertIcon, CheckIcon, ChevronRightIcon, KeyIcon, UserIcon } from "../icons.tsx";

/** A message for a failed sign-in step; a cancelled passkey prompt needs none. */
export function failureMessage(error: unknown): string | null {
	if (error instanceof DOMException && error.name === "NotAllowedError") return null;
	if (error instanceof ApiError) return error.message;
	return error instanceof Error ? error.message : "Something went wrong";
}

/** A failed step's message, next to the form it belongs to. */
export function FormError(props: { message: string | null | undefined }) {
	return (
		<Show when={props.message}>
			{(message) => (
				<p class="form-error" role="alert">
					<AlertIcon size={16} />
					{message()}
				</p>
			)}
		</Show>
	);
}

type Step = "sign-in" | "sign-up" | "recover";
type Run = (step: Step, action: () => Promise<void>) => void;

interface StepProps {
	busy: boolean;
	run: Run;
	error: (step: Step) => string | null;
}

function RecoverWithCode(props: StepProps) {
	const [open, setOpen] = createSignal(false);
	const [code, setCode] = createSignal("");
	return (
		<div class="disclosure" data-open={open() ? "" : undefined}>
			<h3 class="disclosure__heading">
				<button
					type="button"
					class="disclosure__toggle"
					aria-expanded={open()}
					aria-controls="recover-panel"
					onClick={() => setOpen(!open())}
				>
					<ChevronRightIcon size={16} class="disclosure__chevron" />
					Lost your passkeys?
				</button>
			</h3>
			<div id="recover-panel" class="disclosure__panel" hidden={!open()}>
				<p class="hint">Each of your recovery codes signs you in once.</p>
				<form
					class="stack auth-form"
					onSubmit={(event) => {
						event.preventDefault();
						props.run("recover", () => account.recover(code()));
					}}
				>
					<label for="recovery-code">Recovery code</label>
					<input
						id="recovery-code"
						autocomplete="one-time-code"
						spellcheck={false}
						value={code()}
						onInput={(event) => setCode(event.currentTarget.value)}
					/>
					<button
						type="submit"
						class="button button--secondary"
						disabled={props.busy || code() === ""}
					>
						Sign in with a recovery code
					</button>
				</form>
				<FormError message={props.error("recover")} />
			</div>
		</div>
	);
}

function PasskeySignIn(props: StepProps) {
	return (
		<section class="card auth-card auth-card--primary" aria-labelledby="sign-in-heading">
			<span class="auth-card__icon">
				<KeyIcon />
			</span>
			<h2 id="sign-in-heading">Sign in</h2>
			<p class="auth-card__text">
				Use a passkey saved on this device, your phone or a security key.
			</p>
			<button
				type="button"
				class="button button--primary button--large button--block"
				disabled={props.busy}
				onClick={() => props.run("sign-in", account.signIn)}
			>
				Sign in with a passkey
			</button>
			<FormError message={props.error("sign-in")} />
			<RecoverWithCode {...props} />
		</section>
	);
}

function CreateAccount(props: StepProps & { onSignedUp: (codes: string[]) => void }) {
	const [name, setName] = createSignal("");
	return (
		<section class="card auth-card" aria-labelledby="sign-up-heading">
			<span class="auth-card__icon">
				<UserIcon />
			</span>
			<h2 id="sign-up-heading">Create an account</h2>
			<ul class="benefits">
				<li>
					<CheckIcon size={16} />
					Your account keeps 1 GB of files in the cloud.
				</li>
				<li>
					<CheckIcon size={16} />
					It holds no email address or password.
				</li>
				<li>
					<CheckIcon size={16} />
					You sign in with a passkey.
				</li>
			</ul>
			<form
				class="stack auth-form"
				onSubmit={(event) => {
					event.preventDefault();
					props.run("sign-up", async () => {
						props.onSignedUp(await account.signUp(name().trim()));
					});
				}}
			>
				<label for="display-name">Your name</label>
				<input
					id="display-name"
					maxLength={64}
					required
					autocomplete="nickname"
					value={name()}
					onInput={(event) => setName(event.currentTarget.value)}
				/>
				<button
					type="submit"
					class="button button--secondary button--block"
					disabled={props.busy || name().trim() === ""}
				>
					Create account with a passkey
				</button>
			</form>
			<FormError message={props.error("sign-up")} />
		</section>
	);
}

/** Signed out: sign in with a passkey, create an account, or recover with a code. */
export function SignIn(props: { onSignedUp: (codes: string[]) => void }) {
	const [busy, setBusy] = createSignal(false);
	const [failure, setFailure] = createSignal<{ step: Step; message: string } | null>(null);

	const run: Run = async (step, action) => {
		setBusy(true);
		setFailure(null);
		try {
			await action();
		} catch (error) {
			const message = failureMessage(error);
			setFailure(message === null ? null : { step, message });
		} finally {
			setBusy(false);
		}
	};
	const error = (step: Step) => {
		const current = failure();
		return current?.step === step ? current.message : null;
	};

	return (
		<div class="auth-grid">
			<PasskeySignIn busy={busy()} run={run} error={error} />
			<CreateAccount busy={busy()} run={run} error={error} onSignedUp={props.onSignedUp} />
		</div>
	);
}
