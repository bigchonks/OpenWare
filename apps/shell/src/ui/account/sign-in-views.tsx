import { Show } from "solid-js";
import { account } from "../../services/account.ts";
import type { AuthView } from "../../services/modal.ts";
import { KeyIcon } from "../icons.tsx";
import {
	Action,
	CodeInput,
	Divider,
	FormError,
	GoogleMark,
	PasswordInput,
	Switcher,
} from "./sign-in-parts.tsx";

export interface Failure {
	view: AuthView;
	message: string;
	/** The accounts service's error code, by which a view marks the field that was turned down. */
	code: string;
}

/** The error codes with which the accounts service turns down a code as typed. */
const CODE_REFUSALS = new Set(["VERIFICATION_FAILED", "CODE_EXPIRED", "INVALID_REQUEST"]);

const RESEND = { name: "resend" };
const PASSKEY_PROMPT = "Follow your browser's passkey prompt.";
const PASSWORD_HINT = "At least 8 characters. A long phrase works well.";

/** What the views' fields hold. It outlives a change of view, so a step back loses nothing. */
export interface Fields {
	name: string;
	email: string;
	password: string;
	code: string;
	/** The id of the emailed code the user is asked for. */
	codeId: string;
}

export interface ViewProps {
	busy: boolean;
	/** The step that runs: "form" for a view's form, or the name a step gave itself. */
	running: string | null;
	failure: Failure | null;
	fields: Fields;
	set: <K extends keyof Fields>(field: K, value: Fields[K]) => void;
	show: (view: AuthView) => void;
	/** Runs a step, one at a time. `prompt` is announced while it runs. */
	run: (action: () => Promise<void>, step?: { prompt?: string; name?: string }) => void;
	/** Says something went well, such as a code that was sent again. */
	say: (notice: string) => void;
	methods: { email: boolean; google: boolean; passkey: boolean };
	onSignedIn: () => void;
}

const describedBy = (failure: Failure | null, error: string, hint?: string) =>
	failure === null ? hint : error;

function GoogleButton(props: { say: (notice: string) => void; focus?: boolean }) {
	return (
		<button
			type="button"
			class="button button--secondary button--large button--block"
			data-autofocus={props.focus === true ? "" : undefined}
			onClick={() => {
				account.startGoogle();
				props.say("Continue in the Google window.");
			}}
		>
			<GoogleMark />
			Continue with Google
		</button>
	);
}

function EmailField(props: {
	id: string;
	value: string;
	autocomplete: "username" | "email";
	describedBy?: string | undefined;
	onInput: (value: string) => void;
}) {
	return (
		<>
			<label for={props.id}>Email address</label>
			<input
				id={props.id}
				type="email"
				required
				maxLength={254}
				autocomplete={props.autocomplete}
				autocapitalize="off"
				spellcheck={false}
				aria-describedby={props.describedBy}
				value={props.value}
				onInput={(event) => props.onInput(event.currentTarget.value)}
			/>
		</>
	);
}

function PasskeyButton(props: ViewProps & { tone: "primary" | "secondary"; focus: boolean }) {
	return (
		<Action
			type="button"
			tone={props.tone}
			busy={props.busy}
			spinning={props.running === "passkey"}
			disabled={!props.methods.passkey}
			focus={props.focus}
			icon={<KeyIcon />}
			onClick={() =>
				props.run(
					async () => {
						await account.signIn();
						props.onSignedIn();
					},
					{ prompt: PASSKEY_PROMPT, name: "passkey" },
				)
			}
		>
			Sign in with a passkey
		</Action>
	);
}

function PasswordForm(props: ViewProps) {
	return (
		<form
			class="stack auth-form"
			onSubmit={(event) => {
				event.preventDefault();
				props.run(async () => {
					await account.signInWithPassword(props.fields.email, props.fields.password);
					props.onSignedIn();
				});
			}}
		>
			<EmailField
				id="sign-in-email"
				autocomplete="username"
				value={props.fields.email}
				describedBy={describedBy(props.failure, "sign-in-error")}
				onInput={(value) => props.set("email", value)}
			/>
			<span class="auth-form__label-row">
				<label for="sign-in-password">Password</label>
				<button type="button" class="auth__link" onClick={() => props.show("reset")}>
					Forgot password?
				</button>
			</span>
			<PasswordInput
				id="sign-in-password"
				autocomplete="current-password"
				value={props.fields.password}
				describedBy={describedBy(props.failure, "sign-in-error")}
				invalid={props.failure?.code === "VERIFICATION_FAILED"}
				onInput={(value) => props.set("password", value)}
			/>
			<Action type="submit" busy={props.busy} spinning={props.running === "form"}>
				Sign in
			</Action>
		</form>
	);
}

export function SignInView(props: ViewProps) {
	// With an address to type, the form holds the main action and the buttons above it are plain.
	const tone = () => (props.methods.email ? "secondary" : "primary");
	return (
		<>
			<Show when={props.methods.google}>
				<GoogleButton say={props.say} focus />
			</Show>
			<Show when={props.methods.passkey || !(props.methods.email || props.methods.google)}>
				<PasskeyButton {...props} tone={tone()} focus={!props.methods.google} />
			</Show>
			<Show when={props.methods.email}>
				<Divider />
				<PasswordForm {...props} />
			</Show>
			<FormError id="sign-in-error" message={props.failure?.message} />
			<div class="auth__footer">
				<Switcher
					text="New to Openware?"
					label="Create an account"
					onClick={() => props.show("sign-up")}
				/>
				<Switcher
					text="Lost your passkeys?"
					label="Use a recovery code"
					onClick={() => props.show("recover")}
				/>
			</div>
		</>
	);
}

function NameField(props: ViewProps & { focus: boolean; error: string }) {
	return (
		<>
			<label for="display-name">Your name</label>
			<input
				id="display-name"
				maxLength={64}
				required
				autocomplete="name"
				data-autofocus={props.focus ? "" : undefined}
				aria-describedby={describedBy(props.failure, props.error, "display-name-hint")}
				value={props.fields.name}
				onInput={(event) => props.set("name", event.currentTarget.value)}
			/>
			<p id="display-name-hint" class="hint">
				Shown on your account. You can use any name.
			</p>
		</>
	);
}

export function SignUpView(props: ViewProps) {
	const ready = () =>
		props.fields.name.trim() !== "" &&
		props.fields.email.trim() !== "" &&
		props.fields.password !== "";
	return (
		<>
			<Show when={props.methods.google}>
				<GoogleButton say={props.say} focus />
				<Divider />
			</Show>
			<form
				class="stack auth-form"
				onSubmit={(event) => {
					event.preventDefault();
					props.run(async () => {
						const { name, email, password } = props.fields;
						const codeId = await account.signUpWithEmail({
							displayName: name.trim(),
							email,
							password,
						});
						props.set("codeId", codeId);
						props.show("verify");
					});
				}}
			>
				<NameField {...props} focus={!props.methods.google} error="sign-up-error" />
				<EmailField
					id="sign-up-email"
					autocomplete="email"
					value={props.fields.email}
					describedBy={describedBy(props.failure, "sign-up-error")}
					onInput={(value) => props.set("email", value)}
				/>
				<label for="new-password">Password</label>
				<PasswordInput
					id="new-password"
					autocomplete="new-password"
					value={props.fields.password}
					describedBy={describedBy(props.failure, "sign-up-error", "new-password-hint")}
					invalid={props.failure?.code === "WEAK_PASSWORD"}
					onInput={(value) => props.set("password", value)}
				/>
				<p id="new-password-hint" class="hint">
					{PASSWORD_HINT}
				</p>
				<Action
					type="submit"
					busy={props.busy}
					spinning={props.running === "form"}
					disabled={!ready()}
				>
					Create account
				</Action>
			</form>
			<FormError id="sign-up-error" message={props.failure?.message} />
			<div class="auth__footer">
				<Show when={props.methods.passkey}>
					<Switcher
						text="Prefer no password?"
						label="Use a passkey instead"
						onClick={() => props.show("passkey")}
					/>
				</Show>
				<Switcher
					text="Already have an account?"
					label="Sign in"
					onClick={() => props.show("sign-in")}
				/>
			</div>
		</>
	);
}

export function PasskeySignUpView(props: ViewProps & { onSignedUp: (codes: string[]) => void }) {
	return (
		<>
			<Show when={props.methods.google && !props.methods.email}>
				<GoogleButton say={props.say} />
				<Divider />
			</Show>
			<form
				class="stack auth-form"
				onSubmit={(event) => {
					event.preventDefault();
					props.run(async () => props.onSignedUp(await account.signUp(props.fields.name.trim())), {
						prompt: PASSKEY_PROMPT,
					});
				}}
			>
				<NameField {...props} focus error="passkey-error" />
				<Action
					type="submit"
					busy={props.busy}
					spinning={props.running === "form"}
					disabled={!props.methods.passkey || props.fields.name.trim() === ""}
					icon={<KeyIcon />}
				>
					Create account
				</Action>
			</form>
			<FormError id="passkey-error" message={props.failure?.message} />
			<div class="auth__footer">
				<Show when={props.methods.email}>
					<Switcher label="Use an email address instead" onClick={() => props.show("sign-up")} />
				</Show>
				<Switcher
					text="Already have an account?"
					label="Sign in"
					onClick={() => props.show("sign-in")}
				/>
			</div>
		</>
	);
}

/** The code that confirms a new account's address. Six digits submit by themselves. */
export function VerifyView(props: ViewProps) {
	const submit = (code = props.fields.code) =>
		props.run(async () => {
			await account.verifySignUp(props.fields.codeId, code);
			props.onSignedIn();
		});
	const again = () =>
		props.run(async () => {
			const { name, email, password } = props.fields;
			const details = { displayName: name.trim(), email, password };
			props.set("codeId", await account.signUpWithEmail(details));
			props.set("code", "");
			props.say("A new code is on its way.");
		}, RESEND);
	return (
		<>
			<form
				class="stack auth-form"
				onSubmit={(event) => {
					event.preventDefault();
					submit();
				}}
			>
				<label for="email-code">Code</label>
				<CodeInput
					id="email-code"
					focus
					value={props.fields.code}
					describedBy={describedBy(props.failure, "verify-error")}
					invalid={props.failure !== null && CODE_REFUSALS.has(props.failure.code)}
					onInput={(value) => props.set("code", value)}
					onComplete={submit}
				/>
				<Action
					type="submit"
					busy={props.busy}
					spinning={props.running === "form"}
					disabled={props.fields.code.length < 6}
				>
					Create account
				</Action>
			</form>
			<FormError id="verify-error" message={props.failure?.message} />
			<div class="auth__footer">
				<Switcher text="No email?" label="Send a new code" onClick={again} />
				<Switcher label="Use a different address" onClick={() => props.show("sign-up")} />
			</div>
		</>
	);
}

export function RecoverView(props: ViewProps) {
	return (
		<>
			<form
				class="stack auth-form"
				onSubmit={(event) => {
					event.preventDefault();
					props.run(async () => {
						await account.recover(props.fields.code);
						props.onSignedIn();
					});
				}}
			>
				<label for="recovery-code">Recovery code</label>
				<input
					id="recovery-code"
					class="auth-form__code"
					autocomplete="off"
					autocapitalize="characters"
					spellcheck={false}
					placeholder="XXXX-XXXX-XXXX-XXXX"
					data-autofocus=""
					aria-invalid={props.failure !== null && CODE_REFUSALS.has(props.failure.code)}
					aria-describedby={describedBy(props.failure, "recover-error")}
					value={props.fields.code}
					onInput={(event) => props.set("code", event.currentTarget.value)}
				/>
				<Action
					type="submit"
					busy={props.busy}
					spinning={props.running === "form"}
					disabled={props.fields.code.trim() === ""}
				>
					Sign in with a recovery code
				</Action>
			</form>
			<FormError id="recover-error" message={props.failure?.message} />
			<div class="auth__footer">
				<Switcher label="Back to sign in" onClick={() => props.show("sign-in")} />
			</div>
		</>
	);
}

export function ResetView(props: ViewProps) {
	return (
		<>
			<form
				class="stack auth-form"
				onSubmit={(event) => {
					event.preventDefault();
					props.run(async () => {
						props.set("codeId", await account.requestPasswordReset(props.fields.email));
						props.show("new-password");
					});
				}}
			>
				<label for="reset-email">Email address</label>
				<input
					id="reset-email"
					type="email"
					required
					maxLength={254}
					autocomplete="username"
					autocapitalize="off"
					spellcheck={false}
					data-autofocus=""
					aria-describedby={describedBy(props.failure, "reset-error")}
					value={props.fields.email}
					onInput={(event) => props.set("email", event.currentTarget.value)}
				/>
				<Action
					type="submit"
					busy={props.busy}
					spinning={props.running === "form"}
					disabled={props.fields.email.trim() === ""}
				>
					Send code
				</Action>
			</form>
			<FormError id="reset-error" message={props.failure?.message} />
			<div class="auth__footer">
				<Switcher label="Back to sign in" onClick={() => props.show("sign-in")} />
			</div>
		</>
	);
}

export function NewPasswordView(props: ViewProps) {
	const again = () =>
		props.run(async () => {
			props.set("codeId", await account.requestPasswordReset(props.fields.email));
			props.set("code", "");
			props.say("A new code is on its way.");
		}, RESEND);
	const code = () => props.failure !== null && CODE_REFUSALS.has(props.failure.code);
	return (
		<>
			<form
				class="stack auth-form"
				onSubmit={(event) => {
					event.preventDefault();
					props.run(async () => {
						const { codeId, code: typed, password } = props.fields;
						await account.resetPassword(codeId, typed, password);
						props.onSignedIn();
					});
				}}
			>
				<label for="reset-code">Code</label>
				<CodeInput
					id="reset-code"
					focus
					value={props.fields.code}
					describedBy={code() ? "new-password-error" : undefined}
					invalid={code()}
					onInput={(value) => props.set("code", value)}
				/>
				<label for="reset-password">New password</label>
				<PasswordInput
					id="reset-password"
					autocomplete="new-password"
					value={props.fields.password}
					describedBy={
						props.failure?.code === "WEAK_PASSWORD" ? "new-password-error" : "reset-password-hint"
					}
					invalid={props.failure?.code === "WEAK_PASSWORD"}
					onInput={(value) => props.set("password", value)}
				/>
				<p id="reset-password-hint" class="hint">
					{PASSWORD_HINT}
				</p>
				<Action
					type="submit"
					busy={props.busy}
					spinning={props.running === "form"}
					disabled={props.fields.code.length < 6 || props.fields.password === ""}
				>
					Set password and sign in
				</Action>
			</form>
			<FormError id="new-password-error" message={props.failure?.message} />
			<div class="auth__footer">
				<Switcher text="No email?" label="Send a new code" onClick={again} />
				<Switcher label="Back to sign in" onClick={() => props.show("sign-in")} />
			</div>
		</>
	);
}
