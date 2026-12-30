/** Runs `action`. Clears the last message through `report` first, and reports the message of a
 * failure instead of rejecting, so a caller that does not await it leaves no unhandled rejection. */
export async function attempt(
	action: () => Promise<void>,
	report: (message: string | null) => void,
): Promise<void> {
	report(null);
	try {
		await action();
	} catch (failure) {
		report(failure instanceof Error ? failure.message : "Something went wrong.");
	}
}
