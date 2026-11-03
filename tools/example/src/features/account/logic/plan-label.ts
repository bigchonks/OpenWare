import type { User } from "@suite/tool-sdk";

/** A short label describing who is signed in and on which plan. */
export function planLabel(user: User | null): string {
	if (user === null) return "Not signed in";
	return `${user.displayName} (${user.plan === "suite" ? "Suite plan" : "Free plan"})`;
}
