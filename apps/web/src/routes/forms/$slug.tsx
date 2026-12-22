import {
	type FormAvailability,
	showsFormFields,
} from "@StryveForms/forms/availability";
import { ENGLISH } from "@StryveForms/forms/dictionary";
import {
	isEmbedStyleParam,
	parseEmbedStyle,
} from "@StryveForms/forms/embed-style";
import {
	parseAcceptLanguage,
	toLanguage,
} from "@StryveForms/forms/localization";
import { resolveMentions } from "@StryveForms/forms/mentions";
import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import {
	CalendarClockIcon,
	EyeOffIcon,
	type LucideIcon,
	SearchXIcon,
	UsersIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { FormRenderer } from "@/components/form-renderer/form-renderer";
import { PasswordGate } from "@/components/form-renderer/password-gate";
import Loader from "@/components/loader";
import { googleFontCssUrl } from "@/lib/google-fonts";
import type { RouterAppContext } from "@/routes/__root";
import { useTRPC, useTRPCClient } from "@/utils/trpc";

const MAX_LANGUAGES = 10;

/**
 * The visitor's device languages, most wanted first. The browser sends the
 * same list with the first request, so the form is already in the right
 * language in the HTML the server returns.
 */
const deviceLanguages = createIsomorphicFn()
	.server((): string[] =>
		parseAcceptLanguage(getRequestHeader("accept-language"))
	)
	.client((): string[] => [...navigator.languages].slice(0, MAX_LANGUAGES));

/** Named + explicitly-typed so `head` can cast `loaderData` without relying on this router version's broken inference. */
async function fetchPublicForm(
	context: RouterAppContext,
	slug: string,
	lang: string | undefined
) {
	const languages = deviceLanguages();
	const data = await context.queryClient.ensureQueryData(
		context.trpc.public.form.queryOptions({
			languages,
			requestedLanguage: lang,
			slug,
		})
	);
	return { data, languages };
}
type LoaderData = Awaited<ReturnType<typeof fetchPublicForm>>;

/** Shown to workspace members, who can still open a form respondents can't fill in. */
const MEMBER_PREVIEW_NOTICES: Record<
	Exclude<FormAvailability, "open">,
	string
> = {
	closed:
		"This form is closed — respondents see your closed message. You can still test it.",
	draft: "This form is a draft — only you can see it.",
	full: "This form has reached its submission limit — respondents see your limit message, and new submissions are refused.",
};

const TRACKING_PARAMS = [
	"utm_source",
	"utm_medium",
	"utm_campaign",
	"utm_term",
	"utm_content",
	"gclid",
	"fbclid",
	"msclkid",
];

interface UrlPrefillResult {
	autoSubmit: boolean;
	editSubmissionId?: string;
	initialValues: Record<string, unknown>;
	tracking: Record<string, unknown>;
}

/** `?lang=page` in an embed code; `embed.js` swaps it for the website's own language. */
const FOLLOW_PAGE = "page";

/** Parses `?<fieldId>=value`, `?<fieldId>[]=a&<fieldId>[]=b`, JSON objects, tracking, and editor flags from the URL. */
function parseUrlParams(search: string): UrlPrefillResult {
	const params = new URLSearchParams(search);
	const initialValues: Record<string, unknown> = {};
	const tracking: Record<string, unknown> = {};
	const arrayKeys = new Set<string>();

	for (const key of params.keys()) {
		if (key.endsWith("[]")) {
			arrayKeys.add(key.slice(0, -2));
		}
	}
	for (const key of arrayKeys) {
		initialValues[key] = params.getAll(`${key}[]`);
	}
	for (const [key, value] of params.entries()) {
		if (
			key.endsWith("[]") ||
			key === "submission_id" ||
			key === "auto_submit" ||
			key === "embed" ||
			isEmbedStyleParam(key) ||
			(key === "lang" && (value === FOLLOW_PAGE || toLanguage(value) !== null))
		) {
			continue;
		}
		if (TRACKING_PARAMS.includes(key)) {
			tracking[key] = value;
			continue;
		}
		try {
			initialValues[key] = JSON.parse(value);
		} catch {
			initialValues[key] = value;
		}
	}

	return {
		autoSubmit: params.get("auto_submit") === "true",
		editSubmissionId: params.get("submission_id") ?? undefined,
		initialValues,
		tracking,
	};
}

/**
 * Only `embed` and `lang` are validated here — everything else on this route's query
 * string is either a dynamic `?<fieldId>=value` prefill (parsed separately
 * by `parseUrlParams`, below) or one of a few fixed flags
 * (`auto_submit`/`submission_id`) that don't need SSR-safe access. `embed`
 * does: unlike `window.location.search` (empty during SSR), `Route.useSearch()`
 * is populated from the real request URL on the server too, so the
 * `min-h-svh`/padding class the server renders already matches what the
 * client settles on — no embed-mode hydration mismatch.
 */
const searchSchema = z
	.object({
		// The router's default search parser turns a bare `?embed=1` into the
		// *number* 1, not the string "1" — coerce so both `?embed=1` and
		// `?embed=true` keep working regardless of how a value lands here.
		embed: z.coerce.string().optional(),
		// Shows the form in this language instead of the device's. Anything that
		// isn't one of our languages is left alone: it may be a prefill for a
		// question with the id "lang".
		lang: z.string().optional().catch(undefined),
	})
	.passthrough();

/** Preconnect + stylesheet for the form's Google Font, so it's there on first paint. */
function formFontLinks(fontFamily: string | null | undefined) {
	const href = googleFontCssUrl(fontFamily);
	if (!href) {
		return [];
	}
	return [
		{ href: "https://fonts.googleapis.com", rel: "preconnect" },
		{
			crossOrigin: "anonymous" as const,
			href: "https://fonts.gstatic.com",
			rel: "preconnect",
		},
		{ href, rel: "stylesheet" },
	];
}

/** The `?lang=` value when it's a language we know. */
function requestedLanguage(lang: unknown): string | undefined {
	return typeof lang === "string" ? (toLanguage(lang) ?? undefined) : undefined;
}

/** Tells search engines about the form's other languages. */
function languageLinks(
	form: Pick<LoaderData["data"]["form"], "canBeIndexed" | "shareUrl">,
	languages: string[]
) {
	if (!form.canBeIndexed || languages.length < 2) {
		return [];
	}
	return [
		{ href: form.shareUrl, hrefLang: "x-default", rel: "alternate" },
		...languages.map((language) => {
			const url = new URL(form.shareUrl);
			url.searchParams.set("lang", language);
			return { href: url.toString(), hrefLang: language, rel: "alternate" };
		}),
	];
}

export const Route = createFileRoute("/forms/$slug")({
	component: PublicFormPage,
	validateSearch: searchSchema,
	// This router version's `head({ loaderData })` typing collapses to `never`
	// through the normal inference path (a known issue when the same route's
	// `component` is a named function referencing `Route`), so `loaderData` is
	// cast to the loader's own named-function return type instead of relying on it.
	head: ({ loaderData }) => {
		const data = (loaderData as LoaderData | undefined)?.data;
		const dto = data?.form;
		if (!dto) {
			return { meta: [{ title: "StryveForms" }] };
		}
		// `seoMeta`'s fields collapse to `{}` through this passthrough-zod-object's
		// inferred type (same quirk as `analytics` below); cast back to real strings.
		const seo = (dto.seoMeta ?? {}) as {
			page_description?: string | null;
			page_favicon?: string | null;
			page_thumbnail?: string | null;
			page_title?: string | null;
		};
		return {
			links: [
				...(seo.page_favicon ? [{ href: seo.page_favicon, rel: "icon" }] : []),
				...formFontLinks(dto.fontFamily),
				...languageLinks(dto, data.languages),
			],
			meta: [
				{ title: seo.page_title || dto.title },
				seo.page_description
					? { content: seo.page_description, name: "description" }
					: undefined,
				seo.page_thumbnail
					? { content: seo.page_thumbnail, property: "og:image" }
					: undefined,
				dto.canBeIndexed ? undefined : { content: "noindex", name: "robots" },
			].filter((entry): entry is NonNullable<typeof entry> => Boolean(entry)),
		};
	},
	// The same address answers in different languages, so caches must keep them apart.
	headers: () => ({ Vary: "Accept-Language" }),
	notFoundComponent: FormNotFound,
	loaderDeps: ({ search }) => ({
		lang: requestedLanguage((search as { lang?: unknown }).lang),
	}),
	loader: async ({ context, deps, params }) => {
		try {
			return await fetchPublicForm(
				context,
				params.slug,
				// Same broken inference as `loaderData` above.
				(deps as { lang?: string }).lang
			);
		} catch (error) {
			throw notFound({ data: error });
		}
	},
});

/**
 * The "not found" page. The first render happens on the server, which can't
 * see who is signed in — so a draft looks missing even to its own workspace.
 * Once in the browser we ask again with the viewer's session; if they are a
 * member the form loads, otherwise this page simply stays.
 */
function FormNotFound() {
	const { slug } = Route.useParams();
	const search = Route.useSearch();
	const trpc = useTRPC();
	const client = useTRPCClient();
	const queryClient = useQueryClient();
	const router = useRouter();

	// biome-ignore lint/correctness/useExhaustiveDependencies: one attempt per form; the clients are stable for the page's lifetime
	useEffect(() => {
		let stale = false;
		// Exactly what the loader asks for, so it finds this answer.
		const input = {
			languages: deviceLanguages(),
			requestedLanguage: requestedLanguage(search.lang),
			slug,
		};
		client.public.form
			.query(input)
			.then(async (data) => {
				if (stale) {
					return;
				}
				queryClient.setQueryData(trpc.public.form.queryKey(input), data);
				await router.invalidate();
			})
			// Still not found for this viewer: keep showing this page.
			.catch(() => undefined);
		return () => {
			stale = true;
		};
	}, [slug]);

	return (
		<main className="flex min-h-svh items-center justify-center bg-app">
			<ClosedOrFullScreen
				eyebrow="404"
				html={`<p>${ENGLISH.formNotFound}</p>`}
				icon={SearchXIcon}
			/>
		</main>
	);
}

function ClosedOrFullScreen({
	eyebrow,
	html,
	icon: Icon,
}: {
	eyebrow?: string;
	html: string;
	icon: LucideIcon;
}) {
	return (
		<div className="mx-auto flex max-w-md flex-col items-center gap-3 py-24 text-center">
			<div
				aria-hidden="true"
				className="flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground"
			>
				<Icon className="size-5" />
			</div>
			{eyebrow ? (
				<p className="font-mono text-subtle-foreground text-xs">{eyebrow}</p>
			) : null}
			<div
				className="prose prose-sm dark:prose-invert mx-auto prose-headings:font-semibold prose-p:text-muted-foreground"
				// biome-ignore lint/security/noDangerouslySetInnerHtml: form owner's own closed/limit-reached message
				dangerouslySetInnerHTML={{ __html: html }}
			/>
		</div>
	);
}

/** Loads analytics + custom head code once, only for real (non-preview) visitors. */
function useLiveHeadInjections(
	customCode: string | null,
	analytics: { provider?: string | null; trackingId?: string | null } | null
) {
	useEffect(() => {
		if (!customCode) {
			return;
		}
		const wrapper = document.createElement("div");
		wrapper.innerHTML = customCode;
		const nodes = [...wrapper.childNodes];
		for (const node of nodes) {
			document.head.append(node);
		}
		return () => {
			for (const node of nodes) {
				node.parentNode?.removeChild(node);
			}
		};
	}, [customCode]);

	useEffect(() => {
		if (!(analytics?.provider && analytics.trackingId)) {
			return;
		}
		const id = analytics.trackingId;
		const script = document.createElement("script");
		script.async = true;
		if (analytics.provider === "gtm") {
			script.textContent = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`;
		} else if (analytics.provider === "google_analytics") {
			script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
		} else if (analytics.provider === "meta_pixel") {
			script.textContent = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');`;
		}
		document.head.append(script);
		return () => {
			script.remove();
		};
	}, [analytics?.provider, analytics?.trackingId]);
}

/**
 * Embed mode always clears the surrounding html/body background (not just
 * when "Transparent background" is on): the form's own wrapper paints
 * whatever colour it needs, so this just removes the page chrome that would
 * otherwise show as an opaque rectangle around it inside the iframe.
 */
/** Drops the full-viewport min-height on the "closed"/"password"/"max
 * submissions" screens in embed mode too, same reasoning as the form
 * renderer's own `min-h-svh` (see `livePagePadding` in form-renderer.tsx). */
function embedAwareMainClass(isEmbed: boolean, rest: string): string {
	return isEmbed ? rest : `min-h-svh ${rest}`;
}

function useEmbedTransparentPage(isEmbed: boolean) {
	useEffect(() => {
		if (!isEmbed) {
			return;
		}
		const { body, documentElement } = document;
		const previousHtmlBackground = documentElement.style.backgroundColor;
		const previousBodyBackground = body.style.backgroundColor;
		// Without this, a `background: transparent` root still paints as a
		// solid dark canvas when the OS/browser prefers dark colour scheme:
		// browsers auto-darken the UA's default page canvas from
		// `prefers-color-scheme` unless `color-scheme` is explicitly forced
		// away from "auto", so "transparent" alone isn't actually transparent
		// in a dark host page (most visible cross-origin, e.g. a plain HTML
		// page embedding the iframe — same-document navigation hides it since
		// there's nothing else behind the page to reveal the dark canvas).
		const previousHtmlColorScheme = documentElement.style.colorScheme;
		documentElement.style.backgroundColor = "transparent";
		body.style.backgroundColor = "transparent";
		documentElement.style.colorScheme = "light";
		return () => {
			documentElement.style.backgroundColor = previousHtmlBackground;
			body.style.backgroundColor = previousBodyBackground;
			documentElement.style.colorScheme = previousHtmlColorScheme;
		};
	}, [isEmbed]);
}

/**
 * The page around the form is the app's own, in its own language. Screen
 * readers and browser translation look at the document, so it follows the form.
 */
function useDocumentLanguage(language: string | undefined) {
	useEffect(() => {
		if (language) {
			document.documentElement.lang = language;
		}
	}, [language]);
}

/** What visitors read instead of the questions when the form isn't taking answers. */
function unavailableMessage({
	availability,
	dictionary,
	form,
}: LoaderData["data"]): { html: string; icon: LucideIcon } | null {
	if (availability === "closed") {
		return {
			html:
				resolveMentions(form.closedText, {}) ||
				`<p>${dictionary.formClosed}</p>`,
			icon: CalendarClockIcon,
		};
	}
	if (availability === "full") {
		return {
			html:
				resolveMentions(form.maxSubmissionsReachedText, {}) ||
				`<p>${dictionary.maxReached}</p>`,
			icon: UsersIcon,
		};
	}
	return null;
}

/** Languages for the menu above the form; none when the owner turned it off. */
function menuLanguages(data: LoaderData["data"]): string[] {
	return data.form.translations.show_switcher === false ? [] : data.languages;
}

const EMBED_ON = new Set(["1", "true"]);

function PublicFormPage() {
	const { slug } = Route.useParams();
	const trpc = useTRPC();
	const [password, setPassword] = useState<string | undefined>();
	const [passwordSubmitting, setPasswordSubmitting] = useState(false);
	const viewedRef = useRef(false);
	const embedRef = useRef<HTMLElement>(null);
	const search = Route.useSearch();
	const isEmbed = EMBED_ON.has(search.embed ?? "");
	// Read from the router (not `window.location`) so SSR renders the same look.
	// biome-ignore lint/correctness/useExhaustiveDependencies: parsed once per URL
	const embedStyle = useMemo(
		() =>
			isEmbed ? parseEmbedStyle(search as Record<string, unknown>) : undefined,
		[isEmbed]
	);

	useEffect(() => {
		const el = embedRef.current;
		if (!(el && window.parent !== window)) {
			return;
		}
		const observer = new ResizeObserver(() => {
			window.parent.postMessage(
				{ height: el.offsetHeight, slug, type: "stryveforms:resize" },
				"*"
			);
		});
		observer.observe(el);
		return () => observer.disconnect();
	}, [slug]);

	useEmbedTransparentPage(isEmbed);

	const { languages } = Route.useLoaderData() as LoaderData;
	const [language, setLanguage] = useState(() =>
		requestedLanguage(search.lang)
	);
	const query = useQuery({
		...trpc.public.form.queryOptions({
			languages,
			password,
			requestedLanguage: language,
			slug,
		}),
		// Keep the form (and the answers in it) on screen while another language loads.
		placeholderData: keepPreviousData,
	});
	const viewMutation = useMutation(trpc.public.view.mutationOptions());

	const urlState = useMemo(() => {
		if (typeof window === "undefined") {
			return { autoSubmit: false, initialValues: {}, tracking: {} };
		}
		return parseUrlParams(window.location.search);
	}, []);

	const submissionQuery = useQuery({
		...trpc.public.submission.queryOptions({
			password,
			slug,
			submissionId: urlState.editSubmissionId ?? "",
		}),
		enabled: Boolean(urlState.editSubmissionId),
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: fires once the form unlocks, not on every viewMutation identity change
	useEffect(() => {
		if (query.data && !query.data.passwordRequired && !viewedRef.current) {
			viewedRef.current = true;
			viewMutation.mutate({ slug });
		}
	}, [query.data, slug]);

	// The first render happens on the server, which can't see who is signed
	// in, so it answers as a stranger. If that answer hid the questions, ask
	// once more from the browser: a workspace member then gets their preview.
	const recheckedRef = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: one re-check per page load, keyed on the first answer
	useEffect(() => {
		const first = query.data;
		if (
			!first ||
			recheckedRef.current ||
			first.isOwner ||
			first.availability === "open"
		) {
			return;
		}
		recheckedRef.current = true;
		query.refetch();
	}, [query.data]);

	const { data } = query;
	const dict = data?.dictionary ?? ENGLISH;
	const shownLanguage = data?.form.language;
	useDocumentLanguage(shownLanguage);

	const analytics = data?.form.analytics as
		| { provider?: string | null; tracking_id?: string | null }
		| null
		| undefined;
	useLiveHeadInjections(
		data?.passwordRequired ? null : (data?.form.customCode ?? null),
		analytics
			? { provider: analytics.provider, trackingId: analytics.tracking_id }
			: null
	);

	// biome-ignore lint/suspicious/noUnnecessaryConditions: isLoading is a runtime query-status flag
	if (query.isLoading) {
		return <Loader />;
	}
	if (!data) {
		return (
			<main className="flex min-h-svh items-center justify-center bg-app">
				<ClosedOrFullScreen
					eyebrow="404"
					html={`<p>${ENGLISH.formNotFound}</p>`}
					icon={SearchXIcon}
				/>
			</main>
		);
	}

	const languageProps = {
		dir: data.form.layoutRtl ? ("rtl" as const) : undefined,
		lang: data.form.language,
	};

	if (data.passwordRequired) {
		return (
			<main
				{...languageProps}
				className={embedAwareMainClass(
					isEmbed,
					"flex items-center justify-center bg-app p-6"
				)}
			>
				<PasswordGate
					dict={dict}
					onSubmit={(value) => {
						setPasswordSubmitting(true);
						// Same value again (e.g. after a lockout ends): the query key
						// doesn't change, so ask the server again explicitly.
						if (value === password) {
							query.refetch();
						} else {
							setPassword(value);
						}
						setPasswordSubmitting(false);
					}}
					passwordLocked={data.passwordLocked}
					submitting={passwordSubmitting || query.isFetching}
					title={data.form.title}
					wrongPassword={data.wrongPassword}
				/>
			</main>
		);
	}

	const showFields = showsFormFields(data.availability, data.isOwner);
	const message = showFields ? null : unavailableMessage(data);
	if (message) {
		return (
			<main
				{...languageProps}
				className={embedAwareMainClass(
					isEmbed,
					"flex items-center justify-center bg-app p-6"
				)}
			>
				<ClosedOrFullScreen html={message.html} icon={message.icon} />
			</main>
		);
	}

	const initialValues =
		submissionQuery.data && !submissionQuery.isLoading
			? { ...submissionQuery.data.data, ...urlState.initialValues }
			: urlState.initialValues;

	return (
		<main lang={data.form.language} ref={embedRef}>
			{data.isOwner && data.availability !== "open" ? (
				<div className="flex items-center justify-center gap-2 border-warning/30 border-b bg-warning-soft px-4 py-2 text-center font-medium text-sm text-warning">
					<EyeOffIcon aria-hidden="true" className="size-4 shrink-0" />
					{MEMBER_PREVIEW_NOTICES[data.availability]}
				</div>
			) : null}
			<FormRenderer
				autoSubmit={urlState.autoSubmit}
				dictionary={data.dictionary}
				embed={isEmbed}
				embedStyle={embedStyle}
				form={data.form}
				initialValues={initialValues}
				languages={menuLanguages(data)}
				mode="live"
				onLanguageChange={setLanguage}
				onSubmitted={(outcome) => {
					if (window.parent !== window) {
						window.parent.postMessage(
							{ slug, type: "stryveforms:submit", ...outcome },
							"*"
						);
					}
				}}
				password={password}
				submissionId={submissionQuery.data?.submissionId}
				tracking={urlState.tracking}
			/>
		</main>
	);
}
