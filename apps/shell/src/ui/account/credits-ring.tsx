import type { Credits } from "@openware/platform/credits";
import { Show } from "solid-js";
import { formatCount, formatRenewal } from "../../format.ts";
import { account } from "../../services/account.ts";
import { meterTone } from "../storage-meter.tsx";
import { Avatar } from "./avatar.tsx";

/** The credits in words, for the tooltip of the button that holds the ring. */
export function creditsTitle(credits: Credits): string {
	const left = `${formatCount(credits.left)} of ${formatCount(credits.limit)} credits left`;
	return `${left}\nNew credits on ${formatRenewal(credits.renewsAt)}`;
}

function shareLeft({ left, limit }: Credits): number {
	return limit > 0 ? Math.min(1, Math.max(0, left / limit)) : 0;
}

/** The signed-in user's avatar in a ring that empties as the month's credits are used. Decorative. */
export function CreditsAvatar(props: { name: string }) {
	return (
		<span class="credits-avatar">
			<Avatar name={props.name} size="small" />
			<Show when={account.state().credits}>
				{(credits) => (
					<svg
						class="credits-ring"
						viewBox="0 0 40 40"
						data-tone={meterTone(1 - shareLeft(credits()))}
						aria-hidden="true"
					>
						<circle class="credits-ring__track" cx="20" cy="20" r="18.5" />
						<Show when={shareLeft(credits()) > 0}>
							<circle
								class="credits-ring__left"
								cx="20"
								cy="20"
								r="18.5"
								pathLength="100"
								stroke-dasharray={`${shareLeft(credits()) * 100} 100`}
							/>
						</Show>
					</svg>
				)}
			</Show>
		</span>
	);
}
