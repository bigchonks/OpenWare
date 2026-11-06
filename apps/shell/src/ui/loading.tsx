/** A quiet loading line with a spinner, for content that is on its way. */
export function Loading(props: { label: string }) {
	return (
		<p class="loading page-loading">
			<span class="spinner" aria-hidden="true" />
			{props.label}
		</p>
	);
}
