import { For, type JSX } from "solid-js";
import { Link } from "../link.tsx";

const CONTACT = "openwareapp@googlegroups.com";

const SECTIONS: { title: string; text: () => JSX.Element }[] = [
	{
		title: "Without an account",
		text: () => (
			<p>
				Your work and the files you open stay on your device. We do not know who you are, and there
				are no cookies that follow you.
			</p>
		),
	},
	{
		title: "With an account",
		text: () => (
			<>
				<p>We keep:</p>
				<ul>
					<li>your name and email address, and the address of your Google account if you use it</li>
					<li>a scrambled form of your password, which cannot be turned back into it</li>
					<li>the files you save to the cloud</li>
					<li>
						your work in the apps, with the text, pictures, sound and video in your documents, so
						you can go on anywhere
					</li>
					<li>
						whom you share a document with: the email addresses you invite, also of people without
						an account, until you remove them or delete the document
					</li>
					<li>the credits you used, and the computers the Openware app is signed in on</li>
				</ul>
				<p>One cookie keeps you signed in.</p>
			</>
		),
	},
	{
		title: "How your files are kept",
		text: () => (
			<p>
				The website encrypts files and saved work before it stores them, so the storage holds only
				scrambled data. We hold the key, so a new password never costs you your files. It also means
				we could open them. We do so only to give them to you, or when the law makes us.
			</p>
		),
	},
	{
		title: "When you share a document",
		text: () => (
			<p>
				Only you can open a document until you share it. People you invite can view it, or change it
				if you let them, and see your name and email address. Anyone who has its link sees your
				name. People who have it open at the same time see each other's names. You can remove people
				and turn the link off at any time, but not take back what they saw or copied.
			</p>
		),
	},
	{
		title: "What the assistant sees",
		text: () => (
			<p>
				When you ask the assistant something, your question and what it reads in your documents to
				answer it are sent to an AI provider. Without the assistant, nothing you make goes there. An
				AI app of your own that you connect reads what it needs in the documents you have open, and
				what it reads goes to the company that runs it.
			</p>
		),
	},
	{
		title: "What we count",
		text: () => (
			<p>
				Apps can count how often a feature is used. These counts hold no name, no address and
				nothing from your files.
			</p>
		),
	},
	{
		title: "Who works for us",
		text: () => (
			<ul>
				<li>Cloudflare runs the website and sends our emails</li>
				<li>Neon keeps the account details</li>
				<li>Hippius stores the encrypted files</li>
				<li>Google signs you in, if you choose it</li>
			</ul>
		),
	},
	{
		title: "Your choices",
		text: () => (
			<p>
				On your <Link href="/account">account page</Link> you can download everything we keep about
				you, or delete your account. Deleting removes your files at once, and your account details
				from our backups within 30 days.
			</p>
		),
	},
	{
		title: "Questions",
		text: () => (
			<p>
				Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
			</p>
		),
	},
];

/** The page at /privacy: what Openware keeps about people, where, and what they can do about it. */
export function PrivacyPage() {
	return (
		<article class="page privacy" aria-labelledby="privacy-heading">
			<header class="page-header">
				<h1 id="privacy-heading">Privacy</h1>
				<p class="lead">What we keep, where it goes, and how to get it back or delete it.</p>
			</header>
			<For each={SECTIONS}>
				{(section) => (
					<section class="privacy__section">
						<h2>{section.title}</h2>
						{section.text()}
					</section>
				)}
			</For>
		</article>
	);
}
