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

/** An account's credits in its current month, to take a feature's use from. */
export interface Balance {
	/** The credits as the person sees them, once `used` thousandths more are taken. */
	after(used: number): Credits;
	/** Takes `used` thousandths of a credit for a feature. */
	take(feature: string, used: number): Promise<void>;
}

async function balance(context: AccountsContext, user: User): Promise<Balance> {
	const perMonth: CreditsPerMonth = (await context.owner?.credits.current()) ?? DEFAULT_CREDITS;
	const limit = perMonth[user.plan];
	const { period, renewsAt } = creditMonth(user.createdAt, new Date());
	const before = await context.store.creditsUsed(user.id, period);
	return {
		after(used) {
			const left = limit * MILLI - before - used;
			// A part of a credit is still something to use, so only none at all shows as 0.
			return { limit, left: Math.max(0, Math.ceil(left / MILLI)), renewsAt: renewsAt.getTime() };
		},
		take: (feature, used) => context.store.useCredits(user.id, period, feature, used),
	};
}

export async function creditsOf(context: AccountsContext, user: User): Promise<Credits> {
	return (await balance(context, user)).after(0);
}

/**
 * The account's credits for a feature that costs some. Every such feature starts here and takes
 * what it used with `take`. Refused once none are left.
 */
export async function spendable(context: AccountsContext, user: User): Promise<Balance> {
	const found = await balance(context, user);
	const { left, renewsAt } = found.after(0);
	if (left > 0) return found;
	const day = new Date(renewsAt).toLocaleDateString("en-GB", {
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
