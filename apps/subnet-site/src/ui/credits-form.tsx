import { createSignal, For, Show } from "solid-js";
import { describeFailure } from "../errors.ts";
import { type CreditsPerMonth, saveCredits } from "../release-api.ts";
import { settings } from "../settings.ts";

const PLANS = { free: "Free plan", openware: "Openware plan (paid)" };
type Plan = keyof typeof PLANS;
const ORDER = Object.keys(PLANS) as Plan[];

const DOLLARS_PER_CREDIT = 0.001;

/** The credits as numbers, or what is wrong with the fields. */
export function creditsFrom(draft: Record<Plan, string>): CreditsPerMonth | string {
	const credits = { free: 0, openware: 0 };
	for (const plan of ORDER) {
		const value = draft[plan].trim();
		if (!/^\d{1,8}$/.test(value)) return `Enter a whole number of credits for: ${PLANS[plan]}.`;
		credits[plan] = Number(value);
	}
	return credits;
}

/** The most an account with these credits costs in a month, such as "US$0.50". */
export const mostCost = (credits: number): string =>
	`US$${(credits * DOLLARS_PER_CREDIT).toFixed(2)}`;

/** The credits each plan gets a month, which every AI feature uses. */
export function CreditsSection(props: { saved: CreditsPerMonth; onDone: () => void }) {
	const [draft, setDraft] = createSignal({
		free: String(props.saved.free),
		openware: String(props.saved.openware),
	});
	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [done, setDone] = createSignal(false);

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		setDone(false);
		const credits = creditsFrom(draft());
		setError(typeof credits === "string" ? credits : null);
		if (typeof credits === "string") return;
		setPending(true);
		try {
			await saveCredits(settings.releases(), credits);
			setDone(true);
			props.onDone();
		} catch (failure) {
			setError(describeFailure(failure, settings.releases()));
		} finally {
			setPending(false);
		}
	}

	return (
		<>
			<p>
				A free account gets {props.saved.free} credits a month and costs at most{" "}
				{mostCost(props.saved.free)}. An account on the Openware plan gets {props.saved.openware}{" "}
				and costs at most {mostCost(props.saved.openware)}.
			</p>
			<form class="confirm-form" aria-label="Credits" onSubmit={(event) => void submit(event)}>
				<fieldset class="confirm-form__fields" disabled={pending()}>
					<For each={ORDER}>
						{(plan) => (
							<label class="field">
								<span>{PLANS[plan]}: credits a month</span>
								<input
									type="number"
									name={`credits-${plan}`}
									min="0"
									step="1"
									required
									value={draft()[plan]}
									onInput={(event) => {
										const { value } = event.currentTarget;
										setDraft((previous) => ({ ...previous, [plan]: value }));
									}}
								/>
							</label>
						)}
					</For>
					<p class="hint">
						Every AI feature uses the same credits. A change counts at once, also for the month an
						account is in. Credits left at the end of a month do not carry over.
					</p>
				</fieldset>
				<div class="confirm-form__actions">
					<button type="submit" disabled={pending()}>
						{pending() ? "Saving..." : "Save"}
					</button>
				</div>
				<Show when={error()}>
					<p class="message message--error" role="alert">
						{error()}
					</p>
				</Show>
				<Show when={done()}>
					<p class="message message--ok" role="status">
						Every account has the new amounts within 30 seconds.
					</p>
				</Show>
			</form>
		</>
	);
}
