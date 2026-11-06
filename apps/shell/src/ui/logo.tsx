/** The Suite mark: three app tiles and a dot on an accent square. Decorative; pair it with the name. */
export function Logo(props: { size?: number; class?: string }) {
	return (
		<svg
			class={props.class === undefined ? "logo" : `logo ${props.class}`}
			width={props.size ?? 24}
			height={props.size ?? 24}
			viewBox="0 0 24 24"
			aria-hidden="true"
		>
			<rect class="logo__tile" width="24" height="24" rx="6" />
			<rect class="logo__mark" x="6" y="6" width="5" height="5" rx="1.25" />
			<rect class="logo__mark" x="13" y="6" width="5" height="5" rx="1.25" />
			<rect class="logo__mark" x="6" y="13" width="5" height="5" rx="1.25" />
			<circle class="logo__mark" cx="15.5" cy="15.5" r="2.5" />
		</svg>
	);
}
