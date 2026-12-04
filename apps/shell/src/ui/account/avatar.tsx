/** Up to two initials for the avatar: "Grace Hopper" gives "GH". */
function initials(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	return words
		.slice(0, 2)
		.map((word) => word.charAt(0).toUpperCase())
		.join("");
}

/** The signed-in user's initials on an accent disc. Decorative: the name is next to it or on its button. */
export function Avatar(props: { name: string; size?: "small" }) {
	return (
		<span class={props.size === "small" ? "avatar avatar--small" : "avatar"} aria-hidden="true">
			{initials(props.name)}
		</span>
	);
}
