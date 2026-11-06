import { Link } from "../link.tsx";

export function NotFoundPage() {
	return (
		<section class="page page--narrow" aria-labelledby="not-found-heading">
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
