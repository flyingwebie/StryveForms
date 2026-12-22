import type { PublicFormDto } from "@StryveForms/api/lib/serialize";
import { isClassicLayoutFramed } from "@StryveForms/forms/brand";
import type { FormDictionary } from "@StryveForms/forms/dictionary";
import { applyEmbedStyle } from "@StryveForms/forms/embed-style";
import { showsClassicLayoutImages } from "@StryveForms/forms/presentation";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ENV } from "@/env";
import { useGoogleFont } from "@/lib/google-fonts";
import { useTRPC } from "@/utils/trpc";
import { BrandingBadge } from "./branding-badge";
import { CaptchaWidget } from "./captcha-widget";
import { ClassicPresentation } from "./classic-presentation";
import { FocusedPresentation, type SplitImage } from "./focused-presentation";
import {
	FormLocaleContext,
	useFormDictionary,
	useFormLocale,
} from "./form-locale";
import { FormPasswordContext } from "./form-password";
import { ImageCredit } from "./image-credit";
import { LanguageSwitcher } from "./language-switcher";
import { SuccessScreen } from "./success-screen";
import {
	effectiveAccentColor,
	FRAME_SHADOW_VALUE,
	fontFamilyStack,
	formColorVars,
	surfaceTheme,
	useResolvedColorScheme,
} from "./theme";
import type { FormRendererProps, RendererMode } from "./types";
import { useFormEngine } from "./use-form-engine";

const AUTOSAVE_DEBOUNCE_MS = 800;
const PARTIAL_SUBMIT_DEBOUNCE_MS = 3000;

/** Picks the light or dark logo for the resolved scheme, falling back to the other one when only it is set (item 17). */
function resolveLogo(
	form: PublicFormDto,
	scheme: "light" | "dark"
): string | null {
	if (scheme === "dark") {
		return form.logoPictureDark || form.logoPicture;
	}
	return form.logoPicture || form.logoPictureDark;
}

/** Inline style for the card ("frame"): brand background/border/shadow when framed, none when frameless. */
function frameStyleFor(
	form: PublicFormDto,
	framed: boolean,
	scheme: "light" | "dark"
): React.CSSProperties {
	if (!framed) {
		return { background: "none", boxShadow: "none" };
	}
	// Each scheme has its own colours; a light colour is never reused in dark
	// mode (a white card would glare), the theme's own dark surface is used instead.
	const dark = scheme === "dark";
	return {
		backgroundColor:
			(dark ? form.frameBackgroundColorDark : form.frameBackgroundColor) ||
			undefined,
		borderColor:
			(dark ? form.frameBorderColorDark : form.frameBorderColor) || undefined,
		borderStyle: form.frameBorderWidth ? "solid" : undefined,
		borderWidth: form.frameBorderWidth
			? `${form.frameBorderWidth}px`
			: undefined,
		boxShadow: FRAME_SHADOW_VALUE[form.frameShadow],
	};
}

/** Full-bleed background image + dim/blur overlay behind the page — only for the "Card on background image" Classic layout, in Classic forms. */
function BackgroundImageLayer({ form }: { form: PublicFormDto }) {
	if (
		!(
			showsClassicLayoutImages(form.presentationStyle) &&
			form.classicLayout === "card-on-background" &&
			form.backgroundImage
		)
	) {
		return null;
	}
	return (
		<div className="absolute inset-0 -z-10 overflow-hidden">
			<div
				aria-hidden="true"
				className="absolute inset-0"
				style={{
					backgroundImage: `url(${form.backgroundImage})`,
					backgroundPosition: `${form.backgroundImagePositionX}% ${form.backgroundImagePositionY}%`,
					backgroundSize: form.backgroundImageFit,
					filter: form.backgroundOverlayBlur
						? `blur(${form.backgroundOverlayBlur}px)`
						: undefined,
				}}
			/>
			{form.backgroundOverlayOpacity ? (
				<div
					aria-hidden="true"
					className="absolute inset-0 bg-black"
					style={{ opacity: form.backgroundOverlayOpacity / 100 }}
				/>
			) : null}
			<ImageCredit credit={form.backgroundImageCredit ?? undefined} />
		</div>
	);
}

/** "Powered by StryveForms" badge, hidden when the brand/form opts out. */
function OptionalBrandingBadge({
	dict,
	form,
}: {
	dict: FormDictionary;
	form: PublicFormDto;
}) {
	return form.noBranding ? null : <BrandingBadge dict={dict} />;
}

/** Form logo above the title, already resolved to the light/dark variant and the "Show brand logo" toggle. Centered in the classic card, left-aligned on a frameless focused screen. */
const LOGO_ALIGN_CLASS = {
	center: "mx-auto",
	left: "mr-auto",
	right: "ml-auto",
} as const;

function FormLogo({
	alignment,
	fallback,
	show,
	src,
}: {
	/** The brand's chosen position; `fallback` applies when it's unset. */
	alignment: "left" | "center" | "right" | null;
	fallback: "left" | "center";
	show: boolean;
	src: string | null;
}) {
	if (!(show && src)) {
		return null;
	}
	return (
		<img
			alt=""
			className={`mb-4 block h-8 w-auto object-contain ${LOGO_ALIGN_CLASS[alignment ?? fallback]}`}
			height={32}
			src={src}
			width={120}
		/>
	);
}

/** Banner image above the form — for the "Header image" and "Card with header image" Classic layouts, in Classic forms. */
function HeaderImage({ form }: { form: PublicFormDto }) {
	const showsHeader =
		showsClassicLayoutImages(form.presentationStyle) &&
		(form.classicLayout === "header-image" ||
			form.classicLayout === "card-with-header");
	if (!(showsHeader && form.headerImage)) {
		return null;
	}
	return (
		<div className="relative mb-4">
			<img
				alt=""
				className="w-full rounded-xl object-cover"
				height={form.headerImageHeight}
				src={form.headerImage}
				style={{ height: form.headerImageHeight }}
				width={1200}
			/>
			<ImageCredit credit={form.headerImageCredit ?? undefined} />
		</div>
	);
}

/** "Transparent background": the page
 * behind the form shows through instead of a solid colour. In embed mode
 * this is what lets the host page's own background show through the iframe
 * (see routes/forms/$slug.tsx, which also clears the surrounding html/body
 * background when embedded). */
function resolvedPageBackgroundColor(
	form: PublicFormDto,
	scheme: "light" | "dark"
): string | undefined {
	if (form.transparentBackground) {
		return "transparent";
	}
	const color =
		scheme === "dark" ? form.pageBackgroundColorDark : form.pageBackgroundColor;
	return color || undefined;
}

/** Page padding/height for the live (non-preview) renderer: a full-viewport
 * height with generous padding normally, or — embedded (`?embed=1`) — no
 * forced min-height, so the iframe's auto-resize can shrink to fit the form. */
function livePagePadding(
	mode: RendererMode,
	embed: boolean | undefined
): string {
	if (mode !== "live") {
		return "";
	}
	return embed ? "px-3 py-4" : "min-h-svh px-4 py-10";
}

/**
 * Moves keyboard focus to a field's input (after a page change has
 * rendered), so keyboard and screen-reader users land on the first error
 * instead of staying on the submit button.
 */
function focusField(fieldId: string) {
	if (typeof window === "undefined") {
		return;
	}
	window.requestAnimationFrame(() => {
		const el = document.getElementById(fieldId);
		if (!el) {
			return;
		}
		const target = el.matches(FOCUSABLE)
			? el
			: el.querySelector<HTMLElement>(FOCUSABLE);
		(target ?? el).focus({ preventScroll: true });
		el.scrollIntoView({ behavior: "smooth", block: "center" });
	});
}

const FOCUSABLE =
	'input:not([type="hidden"]), textarea, select, button, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

function autosaveKey(formId: string): string {
	return `stryveforms:autosave:${formId}`;
}

/** Pulls `error.data.fieldErrors` out of a tRPC BAD_REQUEST without importing trpc/client's generics. */
function fieldErrorsOf(error: unknown): Record<string, string> | null {
	if (!(error && typeof error === "object" && "data" in error)) {
		return null;
	}
	const { data } = error as { data: unknown };
	if (!(data && typeof data === "object" && "fieldErrors" in data)) {
		return null;
	}
	const { fieldErrors } = data as { fieldErrors: unknown };
	return fieldErrors && typeof fieldErrors === "object"
		? (fieldErrors as Record<string, string>)
		: null;
}

/** The form's site key comes from the API at runtime; the build-time VITE_* keys are a fallback for older setups. */
function captchaSiteKeyFor(
	provider: "hcaptcha" | "recaptcha" | "turnstile",
	fromServer: string | null | undefined
): string {
	if (fromServer) {
		return fromServer;
	}
	const keys = {
		hcaptcha: ENV.VITE_HCAPTCHA_SITE_KEY,
		recaptcha: ENV.VITE_RECAPTCHA_SITE_KEY,
		turnstile: ENV.VITE_TURNSTILE_SITE_KEY,
	};
	return keys[provider] ?? "";
}

function readAutosave(formId: string): Record<string, unknown> | undefined {
	if (typeof window === "undefined") {
		return;
	}
	try {
		const raw = window.localStorage.getItem(autosaveKey(formId));
		return raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
	} catch {
		// Corrupt or inaccessible storage — ignore and start fresh.
	}
}

/**
 * Renders a public form: all field types, classic/focused presentation,
 * live logic & validation, theming, and (in `live` mode) submission to the API.
 */
/** Pushes the form into the other half of the page while a split photo shows (wide layouts only). */
function splitOffsetClass(split: SplitImage | null): string {
	if (!split || split.side === "full") {
		return "";
	}
	return split.side === "left"
		? "@3xl/page:ml-[50%] @3xl/page:pl-6"
		: "@3xl/page:mr-[50%] @3xl/page:pr-6";
}

/** A focused question's photo: one half of the page (split) or the whole background (wallpaper), Typeform-style. */
function SplitImagePanel({ split }: { split: SplitImage | null }) {
	if (!split) {
		return null;
	}
	const { image, side } = split;
	const x = image.focal_point?.x ?? 50;
	const y = image.focal_point?.y ?? 50;
	if (side === "full") {
		return (
			<div className="absolute inset-0 -z-10 overflow-hidden">
				<div aria-hidden="true" className="absolute inset-0">
					<img
						alt=""
						className="fade-in size-full animate-in object-cover duration-500"
						height={900}
						key={image.url}
						src={image.url}
						style={{
							filter: image.brightness
								? `brightness(${1 + image.brightness / 100})`
								: undefined,
							objectPosition: `${x}% ${y}%`,
						}}
						width={1440}
					/>
					<div className="absolute inset-0 bg-black/35" />
				</div>
				<ImageCredit credit={image.credit} />
			</div>
		);
	}
	return (
		<div
			className={`absolute inset-y-0 @3xl/page:block hidden w-1/2 ${side === "left" ? "left-0" : "right-0"}`}
		>
			<img
				alt={image.alt ?? ""}
				className="fade-in size-full animate-in object-cover duration-500"
				height={900}
				key={image.url}
				src={image.url}
				style={{
					filter: image.brightness
						? `brightness(${1 + image.brightness / 100})`
						: undefined,
					objectPosition: `${x}% ${y}%`,
				}}
				width={720}
			/>
			<ImageCredit credit={image.credit} />
		</div>
	);
}

/** The form body: a frameless, full-bleed question (focused, no wallpaper) or the classic/wallpaper card. Split out of `FormRenderer` to keep its cognitive complexity in check. */
function FormBody({
	cardClass,
	columnClass,
	dict,
	focusedFrameless,
	form,
	frameStyle,
	hideTitle,
	interactiveContent,
	isFocused,
	resolvedLogo,
}: {
	cardClass: string;
	columnClass: string;
	dict: FormDictionary;
	focusedFrameless: boolean;
	form: PublicFormDto;
	frameStyle: React.CSSProperties;
	hideTitle: boolean;
	interactiveContent: React.ReactNode;
	isFocused: boolean;
	resolvedLogo: string | null;
}) {
	const dir = form.layoutRtl ? "rtl" : "ltr";
	if (focusedFrameless) {
		// No card: the question itself (rendered by FocusedPresentation, full
		// page-title size) is the only "heading" a focused screen shows.
		return (
			<div
				className="mx-auto flex min-h-[80svh] w-full max-w-3xl flex-col justify-center gap-6 @lg/page:px-16 px-6 py-14"
				dir={dir}
			>
				<FormLogo
					alignment={form.logoAlignment}
					fallback="left"
					show={form.showBrandLogo}
					src={resolvedLogo}
				/>
				{interactiveContent}
				<OptionalBrandingBadge dict={dict} form={form} />
			</div>
		);
	}
	return (
		<div className={columnClass}>
			<HeaderImage form={form} />
			<div
				// `@container`: field widths below respond to this box's own size
				// (e.g. a narrow embed, or a real phone), not the browser viewport.
				className={`sf-card ${cardClass}`}
				dir={dir}
				style={frameStyle}
			>
				<FormLogo
					alignment={form.logoAlignment}
					fallback="center"
					show={form.showBrandLogo}
					src={resolvedLogo}
				/>
				{isFocused || hideTitle ? null : (
					<h1 className="sf-title mb-6 font-semibold text-xl">{form.title}</h1>
				)}
				{interactiveContent}
				<OptionalBrandingBadge dict={dict} form={form} />
			</div>
		</div>
	);
}

/** The presentation (classic/focused) plus the loading gate, captcha and submit error — split out of `FormRenderer` to keep its cognitive complexity in check. */
function FormInteractiveContent({
	captchaSiteKey,
	dict,
	engine,
	form,
	handleSubmit,
	isFocused,
	mode,
	notInteractive,
	onCaptchaToken,
	onProgressChange,
	onSplitImageChange,
	submitError,
	submitting,
}: {
	captchaSiteKey: string;
	dict: FormDictionary;
	engine: ReturnType<typeof useFormEngine>;
	form: PublicFormDto;
	handleSubmit: () => void;
	isFocused: boolean;
	mode: RendererMode;
	notInteractive: boolean;
	onCaptchaToken: (token: string | undefined) => void;
	onProgressChange: (fraction: number | null) => void;
	onSplitImageChange: (split: SplitImage | null) => void;
	submitError: string | undefined;
	submitting: boolean;
}) {
	const disabled = submitting || notInteractive;
	return (
		<>
			{notInteractive ? (
				<div className="mb-3 flex items-center gap-2 text-neutral-400 text-xs">
					<Loader2 className="size-3.5 animate-spin" />
					{dict.loading}
				</div>
			) : null}

			<div
				aria-busy={notInteractive}
				className={
					notInteractive
						? "pointer-events-none opacity-70 transition-opacity"
						: "transition-opacity"
				}
			>
				{isFocused ? (
					<FocusedPresentation
						dict={dict}
						disabled={disabled}
						engine={engine}
						fields={form.properties}
						form={form}
						formSlug={form.slug}
						onProgressChange={onProgressChange}
						onSplitImageChange={onSplitImageChange}
						onSubmit={handleSubmit}
						submitting={submitting}
					/>
				) : (
					<ClassicPresentation
						dict={dict}
						disabled={disabled}
						engine={engine}
						form={form}
						formSlug={form.slug}
						onSubmit={handleSubmit}
						submitting={submitting}
					/>
				)}
			</div>

			{mode === "live" && form.useCaptcha && captchaSiteKey ? (
				<div className="mt-4 rounded-lg border border-neutral-300 p-3 dark:border-neutral-600">
					<CaptchaWidget
						onToken={onCaptchaToken}
						provider={form.captchaProvider}
						siteKey={captchaSiteKey}
					/>
				</div>
			) : null}

			{submitError ? (
				<p className="mt-3 text-red-500 text-sm">{submitError}</p>
			) : null}
		</>
	);
}

interface SubmitOutcome {
	data: Record<string, unknown>;
	redirectUrl?: string | null;
	submissionId?: string;
}

/**
 * Where the respondent is with this form. One value instead of separate
 * "submitting", "error" and "result" flags, so impossible mixes (an error on
 * the thank-you screen, a result while still sending) can't happen.
 *
 *   filling ──submit──▶ submitting ──ok──▶ submitted ──"fill again"──▶ filling
 *                            │
 *                            └──error──▶ filling (with the error shown)
 */
type SubmissionState =
	| { error?: string; phase: "filling" }
	| { phase: "submitting" }
	| { phase: "submitted"; result: SubmitOutcome };

export function FormRenderer(props: FormRendererProps) {
	const { embed, embedStyle, form: savedForm } = props;
	// An embed can restyle this copy of the form (theme, accent, font…)
	// without touching the saved design.
	const form = useMemo(
		() =>
			embed && embedStyle ? applyEmbedStyle(savedForm, embedStyle) : savedForm,
		[embed, embedStyle, savedForm]
	);
	const css = [savedForm.customCss, embed ? savedForm.embedCss : null]
		.filter(Boolean)
		.join("\n");
	const dict = useFormDictionary(form.language, props.dictionary);
	const locale = useMemo(
		() => ({ dict, language: form.language }),
		[dict, form.language]
	);
	return (
		<FormLocaleContext value={locale}>
			{css ? <FormCustomCss css={css} /> : null}
			<FormRendererInner
				{...props}
				form={form}
				hideTitle={Boolean(embed && embedStyle?.hideTitle)}
				transparent={Boolean(embed && embedStyle?.transparent)}
			/>
		</FormLocaleContext>
	);
}

/**
 * The form's own CSS. Classes to target are listed in `STYLE_HOOKS` (forms/embed-style)
 * (`.sf-form`, `.sf-field`, `.sf-input`…). It's the owner's code, like the
 * head HTML; `</style` is escaped so it can't close the tag early.
 */
function FormCustomCss({ css }: { css: string }) {
	return <style>{css.replaceAll("</style", "<\\/style")}</style>;
}

function FormRendererInner({
	autoSubmit,
	className,
	embed,
	form,
	hideTitle,
	initialValues,
	languages,
	mode,
	onLanguageChange,
	onPartialSaved,
	onSubmitted,
	password,
	submissionId: editingSubmissionId,
	tracking,
	transparent,
}: FormRendererProps & { hideTitle: boolean; transparent: boolean }) {
	const trpc = useTRPC();
	const { dict } = useFormLocale();
	const startedAtRef = useRef(Date.now());
	// SSR renders the form fully (for SEO) but disabled: a respondent on a slow
	// connection could otherwise type into the server-rendered inputs before
	// hydration attaches, and React's hydration pass would then overwrite that
	// text once it syncs the DOM to the (still-empty) initial state. Flipping
	// this after mount re-enables the form without ever risking that stomp.
	const [mounted, setMounted] = useState(false);
	useEffect(() => {
		setMounted(true);
	}, []);
	const [captchaToken, setCaptchaToken] = useState<string | undefined>();
	const [submission, setSubmission] = useState<SubmissionState>({
		phase: "filling",
	});
	const submitting = submission.phase === "submitting";
	const submitError =
		submission.phase === "filling" ? submission.error : undefined;
	const result = submission.phase === "submitted" ? submission.result : null;
	// Set the moment a final submit starts, before React re-renders, so a
	// second Enter press or click can't send the form twice.
	const submitLockRef = useRef<boolean>(false);
	// The queue of background saves. Each save waits for the one before it, so
	// two saves never run at once and every save after the first reuses the
	// submission id the first one got. The final submit waits for the whole
	// queue, so it completes that same submission instead of creating another.
	const partialSaveRef = useRef<Promise<void>>(Promise.resolve());
	// Counts queued saves; a queued save is skipped when a newer one is behind it.
	const partialSaveSeqRef = useRef(0);
	const partialSubmissionIdRef = useRef<string | undefined>(
		editingSubmissionId ?? undefined
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: only ever re-seed from autosave once, on the identity of the form being rendered
	const seededInitialValues = useMemo(() => {
		if (mode !== "live" || !form.autoSave || editingSubmissionId) {
			return initialValues;
		}
		const saved = readAutosave(form.id);
		return saved ? { ...saved, ...initialValues } : initialValues;
	}, [form.id]);

	const engine = useFormEngine(
		form.properties,
		form.computedVariables,
		seededInitialValues,
		dict
	);

	const submitMutation = useMutation(trpc.public.submit.mutationOptions());

	// Local autosave of in-progress answers. Only while filling in: a save
	// still pending when the form is sent would otherwise land after the
	// submit cleared it, and the old answers would reappear on the next visit.
	useEffect(() => {
		if (
			mode !== "live" ||
			!form.autoSave ||
			typeof window === "undefined" ||
			submission.phase !== "filling"
		) {
			return;
		}
		const timer = setTimeout(() => {
			window.localStorage.setItem(
				autosaveKey(form.id),
				JSON.stringify(engine.values)
			);
		}, AUTOSAVE_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [engine.values, form.autoSave, form.id, mode, submission.phase]);

	// Debounced partial submission, so an incomplete form is still saved server-side.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `submitMutation`/`tracking`/`onPartialSaved` are stable for the component's lifetime; only re-debounce on answer changes
	useEffect(() => {
		// Only while the respondent is still filling in: once the final submit
		// starts, a late background save could leave a stray partial behind.
		if (
			mode !== "live" ||
			!form.enablePartialSubmissions ||
			submission.phase !== "filling"
		) {
			return;
		}
		const { values } = engine;
		const timer = setTimeout(() => {
			// The final submit has started; it sends these answers itself.
			if (submitLockRef.current) {
				return;
			}
			partialSaveSeqRef.current += 1;
			const seq = partialSaveSeqRef.current;
			partialSaveRef.current = partialSaveRef.current.then(async () => {
				// A newer save is queued with fresher answers; let it do the work.
				if (seq !== partialSaveSeqRef.current) {
					return;
				}
				try {
					const res = await submitMutation.mutateAsync({
						data: values,
						isPartial: true,
						language: form.language,
						password,
						slug: form.slug,
						// Read when this save runs, so it picks up the id an earlier save got.
						submissionId: partialSubmissionIdRef.current,
						tracking,
					});
					if (res.submissionId) {
						partialSubmissionIdRef.current = res.submissionId;
						onPartialSaved?.(res.submissionId);
					}
				} catch {
					// A failed background save is retried on the next change.
				}
			});
		}, PARTIAL_SUBMIT_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [
		engine.values,
		form.enablePartialSubmissions,
		form.slug,
		mode,
		submission.phase,
	]);

	function focusFirstError(errors: Record<string, string>) {
		const firstId = form.properties.find((f) => errors[f.id])?.id;
		if (!firstId) {
			return;
		}
		const pageIndex = engine.pages.findIndex((page) =>
			page.some((f) => f.id === firstId)
		);
		if (pageIndex >= 0) {
			engine.goToPage(pageIndex);
		}
		focusField(firstId);
	}

	function applyFieldErrors(errors: Record<string, string>) {
		for (const [fieldId, message] of Object.entries(errors)) {
			engine.setError(fieldId, message);
		}
		focusFirstError(errors);
	}

	function handleSubmitFailure(error: unknown) {
		const serverFieldErrors = fieldErrorsOf(error);
		if (serverFieldErrors) {
			applyFieldErrors(serverFieldErrors);
		} else {
			setSubmission({
				error: dict.errorSubmit,
				phase: "filling",
			});
		}
	}

	async function handleSubmit() {
		if (submitLockRef.current) {
			return;
		}
		const validation = engine.validateAll();
		if (!validation.valid) {
			applyFieldErrors(validation.errors);
			return;
		}
		if (form.useCaptcha && !captchaToken) {
			setSubmission({
				error: dict.errorCaptcha,
				phase: "filling",
			});
			return;
		}

		if (mode === "preview") {
			setSubmission({
				phase: "submitted",
				result: { data: validation.data },
			});
			onSubmitted?.({ data: validation.data });
			return;
		}

		submitLockRef.current = true;
		setSubmission({ phase: "submitting" });
		try {
			await partialSaveRef.current;
			const completionTime = Math.round(
				(Date.now() - startedAtRef.current) / 1000
			);
			const response = await submitMutation.mutateAsync({
				captchaToken,
				completionTime,
				data: validation.data,
				language: form.language,
				password,
				slug: form.slug,
				submissionId: partialSubmissionIdRef.current,
				tracking,
			});
			if (typeof window !== "undefined" && form.autoSave) {
				window.localStorage.removeItem(autosaveKey(form.id));
			}
			const outcome = {
				completionTime,
				data: response.data as Record<string, unknown>,
				redirectUrl: response.redirectUrl,
				submissionId: response.submissionId ?? undefined,
			};
			setSubmission({ phase: "submitted", result: outcome });
			onSubmitted?.(outcome);
		} catch (error) {
			// Field errors are shown next to their questions; either way the
			// respondent is back to filling in.
			setSubmission({ phase: "filling" });
			handleSubmitFailure(error);
		} finally {
			submitLockRef.current = false;
		}
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: fires once on mount to honor `?auto_submit=true`
	useEffect(() => {
		if (!autoSubmit || result) {
			return;
		}
		const validation = engine.validateAll();
		if (validation.valid) {
			handleSubmit();
		}
	}, [autoSubmit]);

	// Resolves "auto"/"light"/"dark" to what this respondent actually sees,
	// independent of the host page's own dark mode, so the right logo and
	// brand colours always show (item 17: light/dark logo by resolved scheme).
	const scheme = useResolvedColorScheme(form.darkMode);
	useGoogleFont(form.fontFamily);
	// The "Notion" theme is monochrome — every component reading
	// `--color-form`/`--primary` (buttons, radios, stars…) picks this up instead
	// of the form's own accent colour.
	const style = {
		...formColorVars(effectiveAccentColor(form.theme, form.color, scheme)),
		fontFamily: fontFamilyStack(form.fontFamily),
	};
	// Focused forms: the current question's split photo, shown across half the
	// page, and the step-progress fraction for the full-bleed top bar below
	// (rendered at the page's own root instead of inset in a card, and `sticky`
	// rather than `fixed` so it stays scoped to the editor's preview panel too).
	const [splitImage, setSplitImage] = useState<SplitImage | null>(null);
	const [focusedProgress, setFocusedProgress] = useState<number | null>(null);
	// "light" too, so a light form inside the dark app (previews) stays light.
	const schemeClass = scheme === "dark" ? "dark" : "light";
	const resolvedLogo = resolveLogo(form, scheme);
	const pageBackgroundColor = resolvedPageBackgroundColor(form, scheme);
	const pagePadding = livePagePadding(mode, embed);

	// Focused forms never sit in the classic card: a question with a
	// split/no photo renders full-bleed on the page (Typeform style); a
	// "wallpaper" photo instead gets a smaller floating card centered over it.
	const isFocused = form.presentationStyle === "focused";
	const isWallpaper = isFocused && splitImage?.side === "full";
	const focusedFrameless = isFocused && !isWallpaper;

	// The Classic layout preset (item 1: "card" / "card-on-background" /
	// "header-image" / "card-with-header") decides whether a Classic form sits
	// in a framed card at all; `BackgroundImageLayer`/`HeaderImage` above
	// decide whether the background/header image for the other presets show.
	const framed =
		!transparent &&
		(!showsClassicLayoutImages(form.presentationStyle) ||
			isClassicLayoutFramed(form.classicLayout));
	const frameStyle = frameStyleFor(form, framed, scheme);

	const cardClass = isWallpaper
		? // Over a full-bleed photo the card always needs a solid surface, even
			// for the "transparent" theme, or the question is unreadable.
			`${surfaceTheme({ borderRadius: form.borderRadius, theme: form.theme })} @container mx-auto w-full max-w-xl bg-background/90! p-8 shadow-xl backdrop-blur-md`
		: `${surfaceTheme({ borderRadius: form.borderRadius, theme: form.theme, transparentBackground: !framed })} @container w-full p-6 @sm:p-8 @lg:p-10`;
	const columnClass = `relative mx-auto w-full ${form.width === "full" ? "" : "max-w-2xl"}`;

	if (result) {
		// Always frameless/full-page (no card), regardless of presentation
		// style — matching the design's thank-you screen — but keeps whatever
		// background image the form itself shows, for visual continuity.
		return (
			<div
				className={`sf-form ${schemeClass} @container/page relative isolate flex ${pagePadding} items-center justify-center`.concat(
					className ? ` ${className}` : ""
				)}
				style={{ ...style, backgroundColor: pageBackgroundColor }}
			>
				<BackgroundImageLayer form={form} />
				<div className={columnClass} dir={form.layoutRtl ? "rtl" : "ltr"}>
					<FormLogo
						alignment={form.logoAlignment}
						fallback="center"
						show={form.showBrandLogo}
						src={resolvedLogo}
					/>
					<SuccessScreen
						data={result.data}
						dict={dict}
						form={form}
						onRefill={() => {
							setSubmission({ phase: "filling" });
							engine.reset();
							partialSubmissionIdRef.current = undefined;
						}}
						redirectUrl={result.redirectUrl}
						submissionId={result.submissionId}
					/>
					<OptionalBrandingBadge dict={dict} form={form} />
				</div>
			</div>
		);
	}

	const captchaSiteKey = captchaSiteKeyFor(
		form.captchaProvider,
		form.captchaSiteKey
	);
	// Only the live, SSR'd page needs the hydration gate — the editor's preview
	// mounts client-only, so it can be interactive immediately.
	const notInteractive = mode === "live" && !mounted;

	const interactiveContent = (
		<FormPasswordContext value={password}>
			<FormInteractiveContent
				captchaSiteKey={captchaSiteKey}
				dict={dict}
				engine={engine}
				form={form}
				handleSubmit={handleSubmit}
				isFocused={isFocused}
				mode={mode}
				notInteractive={notInteractive}
				onCaptchaToken={setCaptchaToken}
				onProgressChange={setFocusedProgress}
				onSplitImageChange={setSplitImage}
				submitError={submitError}
				submitting={submitting}
			/>
		</FormPasswordContext>
	);

	return (
		<div
			className={`sf-form ${schemeClass} @container/page relative isolate flex flex-col ${className ?? ""}`}
			style={{ ...style, backgroundColor: pageBackgroundColor }}
		>
			{focusedProgress === null ? null : (
				<div
					aria-hidden="true"
					className="sticky inset-x-0 top-0 z-30 h-1 bg-neutral-200 dark:bg-neutral-800"
				>
					<div
						className="h-full bg-[var(--color-form)] transition-all duration-300"
						style={{ width: `${focusedProgress * 100}%` }}
					/>
				</div>
			)}
			<div className={`relative flex-1 ${pagePadding}`}>
				<BackgroundImageLayer form={form} />
				<SplitImagePanel split={splitImage} />

				<div className={splitOffsetClass(splitImage)}>
					{languages && onLanguageChange ? (
						<LanguageSwitcher
							languages={languages}
							onChange={onLanguageChange}
						/>
					) : null}
					<FormBody
						cardClass={cardClass}
						columnClass={columnClass}
						dict={dict}
						focusedFrameless={focusedFrameless}
						form={form}
						frameStyle={frameStyle}
						hideTitle={hideTitle}
						interactiveContent={interactiveContent}
						isFocused={isFocused}
						resolvedLogo={resolvedLogo}
					/>
				</div>
			</div>
		</div>
	);
}
