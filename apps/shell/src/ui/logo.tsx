import { createUniqueId } from "solid-js";

/** The Openware mark: three app tiles and a dot on an accent square. Decorative; pair it with the name. */
export function Logo(props: { size?: number; class?: string }) {
	const gradient = createUniqueId();
	return (
		<svg
			class={props.class === undefined ? "logo" : `logo ${props.class}`}
			width={props.size ?? 24}
			height={props.size ?? 24}
			viewBox="0 0 24 24"
			aria-hidden="true"
		>
			<defs>
				<linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
					<stop class="logo__from" offset="0" />
					<stop class="logo__to" offset="1" />
				</linearGradient>
			</defs>
			<rect width="24" height="24" rx="7" fill={`url(#${gradient})`} />
			<rect class="logo__mark" x="6" y="6" width="5" height="5" rx="1.5" />
			<rect class="logo__mark" x="13" y="6" width="5" height="5" rx="1.5" />
			<rect class="logo__mark" x="6" y="13" width="5" height="5" rx="1.5" />
			<circle class="logo__mark" cx="15.5" cy="15.5" r="2.5" />
		</svg>
	);
}
