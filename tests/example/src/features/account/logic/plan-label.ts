import type { User } from "@openware/tool-sdk";

/** A short label describing who is signed in and on which plan. */
export function planLabel(user: User | null): string {
	if (user === null) return "Not signed in";
	return `${user.displayName} (${user.plan === "openware" ? "Openware plan" : "Free plan"})`;
}
