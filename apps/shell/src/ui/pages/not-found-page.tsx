import { Link } from "../link.tsx";

export function NotFoundPage() {
	return (
		<section class="page page--narrow not-found" aria-labelledby="not-found-heading">
			<p class="not-found__code aurora-text" aria-hidden="true">
				404
			</p>
			<h1 id="not-found-heading">Page not found</h1>
			<p class="lead">The page you asked for does not exist, or it has moved.</p>
			<div class="cluster">
				<Link href="/apps" class="button button--primary">
					Browse apps
				</Link>
				<Link href="/" class="button button--quiet">
					Go to the home page
				</Link>
			</div>
		</section>
	);
}
