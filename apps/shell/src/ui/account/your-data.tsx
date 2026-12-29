import { createSignal, Show } from "solid-js";
import { account } from "../../services/account.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { ArrowRightIcon, DownloadIcon, LockIcon, TrashIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { FormButtons, Row, useSteps } from "./method-parts.tsx";
import { FormError, PasswordInput } from "./sign-in-parts.tsx";

/** Deletes the account once its password is given, or its address when it has no password. */
function DeleteForm(props: { onCancel: () => void }) {
	const { busy, failure, run } = useSteps();
	const [typed, setTyped] = createSignal("");
	const { hasPassword, email } = account.state();
	const describedBy = () =>
		failure() === null ? "delete-account-hint" : "delete-account-hint delete-account-error";
	return (
		<form
			class="stack method-form"
			onSubmit={(event) => {
				event.preventDefault();
				run(async () => {
					await account.deleteAccount(hasPassword ? { password: typed() } : { email: typed() });
					toastState.show(SHELL, "Your account was deleted", "success");
				});
			}}
		>
			<p id="delete-account-hint" class="hint">
				This deletes your account, your cloud files and your saved work for good. Download your data
				first if you want to keep it.
			</p>
			<label for="delete-account-field">
				{hasPassword ? "Your password" : `Type ${email} to confirm`}
			</label>
			<Show
				when={hasPassword}
				fallback={
					<input
						id="delete-account-field"
						type="email"
						required
						autocomplete="off"
						autocapitalize="off"
						spellcheck={false}
						aria-invalid={failure() !== null}
						aria-describedby={describedBy()}
						value={typed()}
						onInput={(event) => setTyped(event.currentTarget.value)}
					/>
				}
			>
				<PasswordInput
					id="delete-account-field"
					autocomplete="current-password"
					value={typed()}
					invalid={failure() !== null}
					describedBy={describedBy()}
					onInput={setTyped}
				/>
			</Show>
			<FormError id="delete-account-error" message={failure()?.message} />
			<FormButtons
				danger
				busy={busy()}
				label="Delete my account"
				disabled={typed().trim() === ""}
				onCancel={props.onCancel}
			/>
		</form>
	);
}

/** Taking everything the account holds along, and deleting it. */
export function YourDataCard() {
	const [deleting, setDeleting] = createSignal(false);
	const toggle = () => {
		setDeleting(!deleting());
		// The form takes focus when it opens, and gives it back to the button when it closes.
		queueMicrotask(() =>
			document.getElementById(deleting() ? "delete-account-field" : "delete-account")?.focus(),
		);
	};
	return (
		<section class="card account-card account-card--wide" aria-labelledby="your-data-heading">
			<header class="account-card__header">
				<h2 id="your-data-heading" class="card-title">
					<LockIcon />
					Your data
				</h2>
			</header>
			<ul class="row-list">
				<Row
					icon={<DownloadIcon size={18} />}
					name="Download your data"
					meta="Your files, saved work and account details in one ZIP file."
					action={
						<a class="button button--small button--secondary" href="/api/account/data" download="">
							Download
						</a>
					}
				/>
				<Row
					icon={<TrashIcon size={18} />}
					name="Delete account"
					meta="Removes your account and everything in it."
					action={
						<button
							type="button"
							id="delete-account"
							class="button button--small button--secondary"
							aria-expanded={deleting()}
							onClick={toggle}
						>
							Delete
						</button>
					}
				>
					<Show when={deleting()}>
						<DeleteForm onCancel={toggle} />
					</Show>
				</Row>
			</ul>
			<Link href="/privacy" class="arrow-link account-card__link">
				What we keep and who sees it
				<ArrowRightIcon />
			</Link>
		</section>
	);
}
