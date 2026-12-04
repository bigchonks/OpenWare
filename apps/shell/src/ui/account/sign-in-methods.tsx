import { createEffect, createSignal, type JSX, on, Show } from "solid-js";
import { account } from "../../services/account.ts";
import { ApiError } from "../../services/api.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { LockIcon, MailIcon, ShieldIcon } from "../icons.tsx";
import { CodeInput, FormError, GoogleMark, PasswordInput } from "./sign-in-parts.tsx";

type Open = "email" | "password" | null;

function Row(props: {
	icon: JSX.Element;
	name: string;
	meta: string;
	action?: JSX.Element;
	children?: JSX.Element;
}) {
	return (
		<li class="key-row method-row">
			<span class="icon-chip">{props.icon}</span>
			<span class="key-row__text">
				<span class="key-row__name">{props.name}</span>
				<span class="key-row__meta">{props.meta}</span>
			</span>
			{props.action}
			{props.children}
		</li>
	);
}

/** One of the card's forms. It runs one step at a time and shows that step's failure itself. */
function useSteps() {
	const [busy, setBusy] = createSignal(false);
	const [failure, setFailure] = createSignal<ApiError | null>(null);
	const run = async (step: () => Promise<void>) => {
		if (busy()) return;
		setBusy(true);
		setFailure(null);
		try {
			await step();
		} catch (error) {
			setFailure(
				error instanceof ApiError ? error : new ApiError(0, "INTERNAL", "Something went wrong"),
			);
		} finally {
			setBusy(false);
		}
	};
	return { busy, failure, run };
}

function FormButtons(props: {
	busy: boolean;
	label: string;
	disabled: boolean;
	onCancel: () => void;
}) {
	return (
		<span class="method-form__buttons">
			<button
				type="submit"
				class="button button--primary"
				disabled={props.disabled}
				aria-disabled={props.busy}
			>
				<Show when={props.busy}>
					<span class="spinner" aria-hidden="true" />
				</Show>
				{props.label}
			</button>
			<button type="button" class="button button--secondary" onClick={() => props.onCancel()}>
				Cancel
			</button>
		</span>
	);
}

/** Adds or changes the account's address: the address, then the code that was sent to it. */
function EmailForm(props: { onDone: () => void }) {
	const { busy, failure, run } = useSteps();
	const [email, setEmail] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [code, setCode] = createSignal("");
	const [codeId, setCodeId] = createSignal<string | null>(null);
	const hasPassword = account.state().hasPassword;
	const send = () =>
		run(async () => {
			setCodeId(await account.requestEmail(email(), hasPassword ? password() : undefined));
			setCode("");
			queueMicrotask(() => document.getElementById("account-email-code")?.focus());
		});
	const confirm = (typed = code()) =>
		run(async () => {
			await account.verifyEmail(codeId() ?? "", typed);
			toastState.show(SHELL, "Email address saved", "success");
			props.onDone();
		});
	return (
		<form
			class="stack method-form"
			onSubmit={(event) => {
				event.preventDefault();
				if (codeId() === null) send();
				else confirm();
			}}
		>
			<Show
				when={codeId() !== null}
				fallback={
					<>
						<label for="account-email">New email address</label>
						<input
							id="account-email"
							type="email"
							required
							maxLength={254}
							autocomplete="email"
							autocapitalize="off"
							spellcheck={false}
							aria-describedby={failure() === null ? undefined : "account-email-error"}
							value={email()}
							onInput={(event) => setEmail(event.currentTarget.value)}
						/>
						<Show when={hasPassword}>
							<label for="account-email-password">Your password</label>
							<PasswordInput
								id="account-email-password"
								autocomplete="current-password"
								value={password()}
								invalid={failure()?.code === "VERIFICATION_FAILED"}
								describedBy={failure() === null ? undefined : "account-email-error"}
								onInput={setPassword}
							/>
						</Show>
					</>
				}
			>
				<label for="account-email-code">Code sent to {email().trim()}</label>
				<CodeInput
					id="account-email-code"
					value={code()}
					invalid={failure() !== null}
					describedBy={failure() === null ? undefined : "account-email-error"}
					onInput={setCode}
					onComplete={confirm}
				/>
			</Show>
			<FormError id="account-email-error" message={failure()?.message} />
			<FormButtons
				busy={busy()}
				label={codeId() === null ? "Send code" : "Confirm"}
				disabled={codeId() === null ? email().trim() === "" : code().length < 6}
				onCancel={props.onDone}
			/>
		</form>
	);
}

function PasswordForm(props: { onDone: () => void }) {
	const { busy, failure, run } = useSteps();
	const [current, setCurrent] = createSignal("");
	const [password, setPassword] = createSignal("");
	const hasPassword = account.state().hasPassword;
	const weak = () => failure()?.code === "WEAK_PASSWORD";
	return (
		<form
			class="stack method-form"
			onSubmit={(event) => {
				event.preventDefault();
				run(async () => {
					await account.setPassword(password(), hasPassword ? current() : undefined);
					toastState.show(SHELL, hasPassword ? "Password changed" : "Password set", "success");
					props.onDone();
				});
			}}
		>
			{/* Password managers file a new password under the address in the form. */}
			<input
				type="email"
				autocomplete="username"
				hidden
				readOnly
				value={account.state().email ?? ""}
			/>
			<Show when={hasPassword}>
				<label for="current-password">Current password</label>
				<PasswordInput
					id="current-password"
					autocomplete="current-password"
					value={current()}
					invalid={failure() !== null && !weak()}
					describedBy={failure() !== null && !weak() ? "account-password-error" : undefined}
					onInput={setCurrent}
				/>
			</Show>
			<label for="account-password">New password</label>
			<PasswordInput
				id="account-password"
				autocomplete="new-password"
				value={password()}
				invalid={weak()}
				describedBy={weak() ? "account-password-error" : "account-password-hint"}
				onInput={setPassword}
			/>
			<p id="account-password-hint" class="hint">
				At least 8 characters. Other devices are signed out.
			</p>
			<FormError id="account-password-error" message={failure()?.message} />
			<FormButtons
				busy={busy()}
				label={hasPassword ? "Change password" : "Set password"}
				disabled={password() === "" || (hasPassword && current() === "")}
				onCancel={props.onDone}
			/>
		</form>
	);
}

function RowButton(props: { id: string; busy: boolean; label: string; onClick: () => void }) {
	return (
		<button
			type="button"
			id={props.id}
			class="button button--small button--secondary"
			aria-disabled={props.busy}
			onClick={() => props.onClick()}
		>
			{props.label}
		</button>
	);
}

interface RowsProps {
	busy: boolean;
	open: Open;
	toggle: (row: Exclude<Open, null>) => void;
	close: (row: Exclude<Open, null>) => void;
}

function EmailRows(props: RowsProps) {
	const state = account.state;
	const passwordMeta = () => {
		if (state().hasPassword) return "Set. Signs you in with your email address.";
		return state().email === null ? "Add an email address first." : "Not set.";
	};
	return (
		<>
			<Row
				icon={<MailIcon size={18} />}
				name="Email address"
				meta={state().email ?? "None. Add one to set a password and to reset it."}
				action={
					<Show when={account.methods().email}>
						<RowButton
							id="change-email"
							busy={props.busy}
							label={state().email === null ? "Add" : "Change"}
							onClick={() => props.toggle("email")}
						/>
					</Show>
				}
			>
				<Show when={props.open === "email"}>
					<EmailForm onDone={() => props.close("email")} />
				</Show>
			</Row>
			<Row
				icon={<LockIcon size={18} />}
				name="Password"
				meta={passwordMeta()}
				action={
					<Show when={state().email !== null}>
						<RowButton
							id="change-password"
							busy={props.busy}
							label={state().hasPassword ? "Change" : "Set a password"}
							onClick={() => props.toggle("password")}
						/>
					</Show>
				}
			>
				<Show when={props.open === "password"}>
					<PasswordForm onDone={() => props.close("password")} />
				</Show>
			</Row>
		</>
	);
}

function GoogleRow(props: { busy: boolean; run: (action: () => Promise<void>) => void }) {
	const connected = () => account.state().google;
	const disconnect = () =>
		props.run(async () => {
			await account.disconnectGoogle();
			toastState.show(SHELL, "Google disconnected");
		});
	return (
		<Row
			icon={<GoogleMark />}
			name="Google"
			meta={connected() === null ? "Not connected." : `Connected as ${connected()}.`}
			action={
				<RowButton
					id={connected() === null ? "connect-google" : "disconnect-google"}
					busy={props.busy}
					label={connected() === null ? "Connect" : "Disconnect"}
					onClick={() => (connected() === null ? account.startGoogle("connect") : disconnect())}
				/>
			}
		/>
	);
}

/**
 * The account's email address, password and Google connection. Each row shows what is set and
 * opens its own form. It is left out where the accounts service offers passkeys alone and the
 * account uses nothing else.
 */
export function SignInMethodsCard(props: {
	busy: boolean;
	run: (action: () => Promise<void>) => void;
}) {
	const [open, setOpen] = createSignal<Open>(null);
	const state = account.state;
	const methods = account.methods;
	const email = () => methods().email || state().email !== null || state().hasPassword;
	const google = () => methods().google || state().google !== null;
	// A form that closes takes its focused control with it, so focus returns to the row's button.
	const close = (row: Exclude<Open, null>) => {
		setOpen(null);
		queueMicrotask(() => document.getElementById(`change-${row}`)?.focus());
	};
	const toggle = (row: Exclude<Open, null>) => {
		if (props.busy) return;
		setOpen(open() === row ? null : row);
		queueMicrotask(() =>
			document.querySelector<HTMLElement>(".method-form input:not([hidden])")?.focus(),
		);
	};
	// Connecting Google ends in its own window, which reports a failure through the account service.
	createEffect(
		on(
			account.googleFailure,
			(problem) => {
				if (problem !== null && problem.message !== "")
					toastState.show(SHELL, problem.message, "error");
			},
			{ defer: true },
		),
	);
	return (
		<Show when={email() || google()}>
			<section class="card account-card account-card--wide" aria-labelledby="methods-heading">
				<header class="account-card__header">
					<h2 id="methods-heading" class="card-title">
						<ShieldIcon />
						Sign-in methods
					</h2>
				</header>
				<p class="account-card__text">
					Each of these signs you in to the same account. Keep more than one, so that losing one
					does not lock you out.
				</p>
				<ul class="row-list">
					<Show when={email()}>
						<EmailRows busy={props.busy} open={open()} toggle={toggle} close={close} />
					</Show>
					<Show when={google()}>
						<GoogleRow busy={props.busy} run={props.run} />
					</Show>
				</ul>
			</section>
		</Show>
	);
}
