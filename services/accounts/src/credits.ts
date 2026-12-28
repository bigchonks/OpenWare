import {
	type Credits,
	type CreditsPerMonth,
	creditMonth,
	DEFAULT_CREDITS,
	MILLI,
} from "@openware/platform/credits";
import type { AccountsContext } from "./context.ts";
import { HttpError } from "./http.ts";
import type { User } from "./store.ts";

interface Month {
	/** What the plan gives, in thousandths of a credit. */
	limit: number;
	period: string;
	/** The credits as the person sees them, once `used` thousandths are gone. */
	shown(used: number): Credits;
}

async function monthOf(context: AccountsContext, user: User): Promise<Month> {
	const perMonth: CreditsPerMonth = (await context.owner?.credits.current()) ?? DEFAULT_CREDITS;
	const limit = perMonth[user.plan];
	const { period, renewsAt } = creditMonth(user.createdAt, new Date());
	return {
		limit: limit * MILLI,
		period,
		shown(used) {
			const left = limit * MILLI - used;
			// A part of a credit is still something to use, so only none at all shows as 0.
			return { limit, left: Math.max(0, Math.ceil(left / MILLI)), renewsAt: renewsAt.getTime() };
		},
	};
}

export async function creditsOf(context: AccountsContext, user: User): Promise<Credits> {
	const month = await monthOf(context, user);
	return month.shown(await context.store.creditsUsed(user.id, month.period));
}

/** The credits set aside for one request to a feature. */
export interface Held {
	/** The credits left once the request has used `used` thousandths. */
	after(used: number): Credits;
	/** Takes what the request used, in thousandths, and gives the rest back. 0 when it never ran. */
	settle(used: number): Promise<void>;
}

/**
 * Sets credits aside for one request to a feature that costs some, before any of the work: `most` is
 * the most it can use, in thousandths. Every such request starts here and ends with `settle`.
 * Refused once none are left.
 */
export async function hold(
	context: AccountsContext,
	user: User,
	feature: string,
	most: number,
): Promise<Held> {
	const { limit, period, shown } = await monthOf(context, user);
	const found = await context.store.holdCredits(user.id, period, feature, { most, limit });
	if (found === null) {
		const day = new Date(shown(limit).renewsAt).toLocaleDateString("en-GB", {
			day: "numeric",
			month: "long",
			timeZone: "UTC",
		});
		throw new HttpError(
			429,
			"OUT_OF_CREDITS",
			`You have used this month's credits. You get new ones on ${day}`,
		);
	}
	const { before, held } = found;
	return {
		after: (used) => shown(before + used),
		settle: (used) => context.store.settleCredits(user.id, period, feature, { held, used }),
	};
}
