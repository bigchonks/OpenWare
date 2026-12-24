import logo from "../assets/logo.webp";

/** Openware's logo. Decorative; pair it with the name. */
export function Logo(props: { size?: number; class?: string }) {
	return (
		<img
			class={props.class === undefined ? "logo" : `logo ${props.class}`}
			src={logo}
			width={props.size ?? 24}
			height={props.size ?? 24}
			alt=""
			draggable="false"
		/>
	);
}
