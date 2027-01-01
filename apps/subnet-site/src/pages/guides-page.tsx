import { createEffect, createResource, For, on, Show } from "solid-js";
import { GUIDES, type Guide, type GuideHeading } from "../guide-list.ts";
import { drawDiagrams, enableCopying, readGuide } from "../guides.ts";
import { guideHref, href } from "../router.ts";

const REPOSITORY = (import.meta.env.VITE_REPOSITORY_URL ?? "").replace(/\/+$/, "");
const GROUPS = [...new Set(GUIDES.map((guide) => guide.group))];

const inGroup = (group: string) => GUIDES.filter((guide) => guide.group === group);

/** Every guide, by who it is for. */
export function GuidesPage() {
	return (
		<>
			<div class="intro">
				<h1>Guides</h1>
				<p>How to mine, how to run a validator, and how work is scored and paid.</p>
			</div>
			<For each={GROUPS}>
				{(group) => (
					<section class="guide-group" aria-labelledby={`guides-${group}`}>
						<h2 id={`guides-${group}`}>{group}</h2>
						<ul class="guide-cards">
							<For each={inGroup(group)}>
								{(guide) => (
									<li class="guide-card">
										<a href={guideHref(guide.id)}>{guide.title}</a>
										<p>{guide.text}</p>
									</li>
								)}
							</For>
						</ul>
					</section>
				)}
			</For>
		</>
	);
}

function GuideMenu(props: { current: string }) {
	return (
		<nav class="guide-menu" aria-label="Guides">
			<For each={GROUPS}>
				{(group) => (
					<>
						<p class="guide-menu__group">{group}</p>
						<ul>
							<For each={inGroup(group)}>
								{(guide) => (
									<li>
										<a
											href={guideHref(guide.id)}
											aria-current={guide.id === props.current ? "page" : undefined}
										>
											{guide.title}
										</a>
									</li>
								)}
							</For>
						</ul>
					</>
				)}
			</For>
		</nav>
	);
}

function Contents(props: { guide: Guide; headings: GuideHeading[] }) {
	return (
		<Show when={props.headings.length > 1}>
			<nav class="guide-contents" aria-label="On this page">
				<p class="guide-menu__group">On this page</p>
				<ul>
					<For each={props.headings}>
						{(heading) => (
							<li data-depth={heading.depth}>
								<a href={guideHref(props.guide.id, heading.id)}>{heading.text}</a>
							</li>
						)}
					</For>
				</ul>
			</nav>
		</Show>
	);
}

/** One guide, made from its Markdown file in the repository, with its sections beside it. */
export function GuidePageView(props: { guide: Guide; section: string | null }) {
	const [page] = createResource(() => props.guide.id, readGuide);
	let article: HTMLDivElement | undefined;
	const show = (section: string | null) => {
		if (section === null) return;
		const heading = document.getElementById(section);
		heading?.scrollIntoView();
		heading?.focus({ preventScroll: true });
	};
	createEffect(
		on([page, () => props.section], async ([read, section], before) => {
			if (read === undefined || article === undefined) return;
			if (before?.[0] !== read) {
				enableCopying(article);
				// A diagram above the section moves it, so they are drawn first.
				await drawDiagrams(article).catch(() => undefined);
			}
			show(section);
		}),
	);
	return (
		<div class="guide">
			<GuideMenu current={props.guide.id} />
			<article class="guide-text">
				<p class="guide-all">
					<a href={href("guides")}>All guides</a>
				</p>
				<h1>{props.guide.title}</h1>
				<Show when={page.error}>
					<p role="alert">This guide could not be loaded. Reload the page to try again.</p>
				</Show>
				<Show when={!page.error && page()} keyed>
					{(read) => (
						<>
							{/* The site's own documents, which the build escapes. */}
							<div ref={article} innerHTML={read.html} />
							<Show when={REPOSITORY !== ""}>
								<p class="guide-source">
									<a
										href={`${REPOSITORY}/blob/main/${props.guide.path}`}
										target="_blank"
										rel="noopener"
									>
										This page on GitHub
									</a>
								</p>
							</Show>
						</>
					)}
				</Show>
			</article>
			<Contents guide={props.guide} headings={page.error ? [] : (page()?.headings ?? [])} />
		</div>
	);
}
