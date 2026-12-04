import { createSignal, For, onMount, Show } from "solid-js";
import { downloadFile } from "../../services/files.ts";
import { attempt } from "../files/file-parts.tsx";
import { CheckIcon, DownloadIcon, LifebuoyIcon } from "../icons.tsx";

/**
 * New recovery codes, shown once: the account keeps only their hashes. The card replaces the form
 * or button that asked for the codes, so its heading takes focus and screen readers announce it.
 */
export function RecoveryCodes(props: {
	codes: string[];
	onDone?: () => void;
	/** Ids of the heading and the text under it, for a dialog that is named by them. */
	titleId?: string;
	textId?: string;
	/** Without the card around it, inside a dialog that draws its own panel. */
	plain?: boolean;
}) {
	const [copied, setCopied] = createSignal(false);
	let heading: HTMLHeadingElement | undefined;
	onMount(() => heading?.focus());

	const copy = () =>
		attempt("Could not copy the codes", async () => {
			await navigator.clipboard.writeText(props.codes.join("\n"));
			setCopied(true);
		});

	return (
		<section
			aria-labelledby={props.titleId ?? "codes-heading"}
			class={props.plain === true ? "recovery-card recovery-card--plain" : "card recovery-card"}
		>
			<span class="auth-card__icon auth-card__icon--warning">
				<LifebuoyIcon />
			</span>
			<h2 ref={heading} id={props.titleId ?? "codes-heading"} tabindex="-1">
				Save your recovery codes
			</h2>
			<p id={props.textId} class="recovery-card__text">
				If you lose every passkey, each code signs you in once. This is the only time they are
				shown, so keep them somewhere safe, such as a password manager.
			</p>
			<ol class="recovery-codes">
				<For each={props.codes}>{(code) => <li>{code}</li>}</For>
			</ol>
			<div class="recovery-card__actions">
				<button type="button" class="button button--secondary" onClick={copy}>
					<Show when={copied()}>
						<CheckIcon />
					</Show>
					{copied() ? "Copied" : "Copy codes"}
				</button>
				<button
					type="button"
					class="button button--secondary"
					onClick={() =>
						downloadFile("openware-recovery-codes.txt", `${props.codes.join("\n")}\n`, "text/plain")
					}
				>
					<DownloadIcon />
					Download
				</button>
				<Show when={props.onDone}>
					{(done) => (
						<button
							type="button"
							class="button button--primary recovery-card__done"
							onClick={() => done()()}
						>
							I have saved them
						</button>
					)}
				</Show>
			</div>
		</section>
	);
}
