/** The unit AI features are paid in. A credit is a tenth of a US cent of what the model costs. */
export const MILLI = 1000;

/** The credits an account of each plan gets a month. */
export interface CreditsPerMonth {
	free: number;
	openware: number;
}

export const DEFAULT_CREDITS: CreditsPerMonth = { free: 500, openware: 3000 };

/** An account's credits as its owner sees them. */
export interface Credits {
	/** What the plan gives a month. */
	limit: number;
	left: number;
	/** When the next month's credits come, in milliseconds since 1970. */
	renewsAt: number;
}

const MOST = 10_000_000;

/** What is wrong with the amounts the owner page sent, or null. */
export function creditsProblem(value: Record<string, unknown>): string | null {
	const wrong = (["free", "openware"] as const).find((plan) => {
		const amount = value[plan];
		return !Number.isSafeInteger(amount) || (amount as number) < 0 || (amount as number) > MOST;
	});
	return wrong === undefined ? null : `${wrong} must be a whole number of credits`;
}

/** The day a month of an account starts in the given month: its own day, or the month's last. */
function startIn(year: number, month: number, day: number): Date {
	const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
	return new Date(Date.UTC(year, month, Math.min(day, last)));
}

/**
 * The month of credits an account is in: it starts on the day of the month the account was made
 * (UTC), so an account made on the 31st starts on the last day of a shorter month.
 */
export function creditMonth(createdAt: Date, now: Date): { period: string; renewsAt: Date } {
	const day = createdAt.getUTCDate();
	const [year, month] = [now.getUTCFullYear(), now.getUTCMonth()];
	const here = startIn(year, month, day);
	const started = here.getTime() <= now.getTime();
	const start = started ? here : startIn(year, month - 1, day);
	const renewsAt = started ? startIn(year, month + 1, day) : here;
	return { period: start.toISOString().slice(0, 10), renewsAt };
}
