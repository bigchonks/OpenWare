import { createSignal, type JSX, Show } from "solid-js";
import { AlertIcon } from "../icons.tsx";

/** A failed step's message, next to the form it belongs to. A field names it by `id` as its description. */
export function FormError(props: { message: string | null | undefined; id?: string }) {
	return (
		<Show when={props.message}>
			{(message) => (
				<p id={props.id} class="notice notice--danger" role="alert">
					<AlertIcon size={16} />
					{message()}
				</p>
			)}
		</Show>
	);
}

/** A line under a view that leads to another one, or does a small thing such as sending a code again. */
export function Switcher(props: { text?: string; label: string; onClick: () => void }) {
	return (
		<p class="auth__switch">
			{props.text === undefined ? "" : `${props.text} `}
			<button type="button" class="auth__link" onClick={() => props.onClick()}>
				{props.label}
			</button>
		</p>
	);
}

/**
 * A full-width button of the panel that shows a spinner while its step runs. It only looks disabled
 * meanwhile: a disabled button would drop keyboard focus.
 */
export function Action(props: {
	type: "button" | "submit";
	tone?: "primary" | "secondary";
	busy: boolean;
	/** Whether this button's own step is the one that runs. Left out, any step counts. */
	spinning?: boolean;
	disabled?: boolean;
	focus?: boolean;
	icon?: JSX.Element;
	onClick?: () => void;
	children: JSX.Element;
}) {
	return (
		<button
			type={props.type}
			class={`button button--${props.tone ?? "primary"} button--large button--block`}
			disabled={props.disabled === true}
			aria-disabled={props.busy}
			data-autofocus={props.focus === true ? "" : undefined}
			onClick={() => props.onClick?.()}
		>
			<Show when={props.spinning ?? props.busy} fallback={props.icon}>
				<span class="spinner" aria-hidden="true" />
			</Show>
			{props.children}
		</button>
	);
}

/** Google's mark, in its own colours as Google's sign-in guidelines ask. */
export function GoogleMark(props: { size?: number }) {
	return (
		<svg
			class="icon"
			width={props.size ?? 18}
			height={props.size ?? 18}
			viewBox="0 0 18 18"
			aria-hidden="true"
		>
			<path
				fill="#4285F4"
				d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
			/>
			<path
				fill="#34A853"
				d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"
			/>
			<path
				fill="#FBBC05"
				d="M3.96 10.71A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.04l3-2.33z"
			/>
			<path
				fill="#EA4335"
				d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z"
			/>
		</svg>
	);
}

/** "or", between the buttons that sign in elsewhere and the form. */
export function Divider() {
	return (
		<p class="auth__divider">
			<span>or</span>
		</p>
	);
}

/** A password input with a button that shows what was typed. */
export function PasswordInput(props: {
	id: string;
	value: string;
	autocomplete: "current-password" | "new-password";
	describedBy?: string | undefined;
	invalid?: boolean;
	onInput: (value: string) => void;
}) {
	const [shown, setShown] = createSignal(false);
	return (
		<span class="password-input">
			<input
				id={props.id}
				type={shown() ? "text" : "password"}
				required
				minLength={props.autocomplete === "new-password" ? 8 : undefined}
				maxLength={128}
				autocomplete={props.autocomplete}
				autocapitalize="off"
				spellcheck={false}
				aria-describedby={props.describedBy}
				aria-invalid={props.invalid === true}
				value={props.value}
				onInput={(event) => props.onInput(event.currentTarget.value)}
			/>
			<button
				type="button"
				class="password-input__toggle"
				aria-pressed={shown()}
				aria-controls={props.id}
				onClick={() => setShown((now) => !now)}
			>
				{shown() ? "Hide" : "Show"}
				<span class="visually-hidden"> password</span>
			</button>
		</span>
	);
}

/** The 6-digit code from an email. `onComplete` runs once all six digits are in. */
export function CodeInput(props: {
	id: string;
	value: string;
	describedBy?: string | undefined;
	invalid?: boolean;
	focus?: boolean;
	onInput: (value: string) => void;
	onComplete?: (code: string) => void;
}) {
	return (
		<input
			id={props.id}
			class="auth-form__code auth-form__code--digits"
			inputmode="numeric"
			autocomplete="one-time-code"
			pattern="[0-9 ]*"
			maxLength={7}
			required
			placeholder="000000"
			data-autofocus={props.focus === true ? "" : undefined}
			aria-describedby={props.describedBy}
			aria-invalid={props.invalid === true}
			value={props.value}
			onInput={(event) => {
				const digits = event.currentTarget.value.replaceAll(/\D/g, "").slice(0, 6);
				event.currentTarget.value = digits;
				props.onInput(digits);
				if (digits.length === 6) props.onComplete?.(digits);
			}}
		/>
	);
}
