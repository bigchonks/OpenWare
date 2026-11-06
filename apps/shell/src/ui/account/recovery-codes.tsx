import { createSignal, For, Show } from "solid-js";
import { downloadFile } from "../../services/files.ts";
import { CheckIcon, DownloadIcon, LifebuoyIcon } from "../icons.tsx";

/** New recovery codes, shown once: the account keeps only their hashes. */
export function RecoveryCodes(props: { codes: string[]; onDone?: () => void }) {
	const [copied, setCopied] = createSignal(false);

	async function copy(): Promise<void> {
		await navigator.clipboard.writeText(props.codes.join("\n"));
		setCopied(true);
	}

	return (
		<section aria-labelledby="codes-heading" class="card recovery-card">
			<span class="auth-card__icon auth-card__icon--warning">
				<LifebuoyIcon />
			</span>
			<h2 id="codes-heading">Save your recovery codes</h2>
			<p class="recovery-card__text">
				If you lose every passkey, each code signs you in once. This is the only time they are
				shown, so keep them somewhere safe, such as a password manager.
			</p>
			<ol class="recovery-codes">
				<For each={props.codes}>{(code) => <li>{code}</li>}</For>
			</ol>
			<div class="recovery-card__actions">
				<button type="button" class="button button--secondary" onClick={copy}>
					<Show when={copied()}>
						<CheckIcon size={16} />
					</Show>
					{copied() ? "Copied" : "Copy codes"}
				</button>
				<button
					type="button"
					class="button button--secondary"
					onClick={() =>
						downloadFile("suite-recovery-codes.txt", `${props.codes.join("\n")}\n`, "text/plain")
					}
				>
					<DownloadIcon size={16} />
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
