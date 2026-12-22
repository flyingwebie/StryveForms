import { blockForField, effectiveFieldWidth } from "@StryveForms/forms/blocks";
import { resolveMentions } from "@StryveForms/forms/mentions";
import type { FieldLayout } from "@StryveForms/forms/settings";
import type { FormField } from "@StryveForms/forms/types";
import type { ReactNode } from "react";
import { PrivacyPolicyLabel } from "./fields/privacy-policy-label";
import type { FormSize, FormTheme } from "./theme";
import { labelTheme } from "./theme";

/**
 * Container-query variants (`@md:` etc), not viewport (`md:`) ones: a field's
 * width must respond to the actual width of the form's own box — the mobile
 * preview panel, an embedded/narrow column, or a real phone — not the
 * browser window, which can stay wide while the form itself is narrow.
 * Requires `@container` on an ancestor (set on the form root / canvas).
 */
const WIDTH_CLASS: Record<string, string> = {
	"1/2": "col-span-12 @md:col-span-6",
	"1/3": "col-span-12 @md:col-span-4",
	"1/4": "col-span-12 @md:col-span-3",
	"2/3": "col-span-12 @md:col-span-8",
	"3/4": "col-span-12 @md:col-span-9",
	full: "col-span-12",
};

const ALIGN_CLASS: Record<string, string> = {
	center: "text-center",
	justify: "text-justify",
	left: "text-start",
	right: "text-end",
};

export interface FieldWrapperProps {
	children: ReactNode;
	error?: string;
	field: FormField;
	/** Classic forms: stacked labels, side labels, or two columns. */
	fieldLayout?: FieldLayout | undefined;
	/** Checkbox / toggle switch: the control renders first, with its label inline to the right. */
	inlineLabel?: boolean;
	mentionValues: Record<string, unknown>;
	presentation: "classic" | "focused";
	required: boolean;
	size: FormSize;
	theme: FormTheme;
	uppercaseLabels: boolean;
}

export function fieldWidthClass(
	field: FormField,
	fieldLayout?: FieldLayout | null
): string {
	const width = effectiveFieldWidth(field, fieldLayout) ?? "full";
	return WIDTH_CLASS[width] ?? WIDTH_CLASS.full;
}

/** Same grid-span classes as {@link fieldWidthClass}, keyed by width directly — used by the editor's live resize preview. */
export function widthClassFor(width: FormField["width"]): string {
	return WIDTH_CLASS[width ?? "full"] ?? WIDTH_CLASS.full;
}

function HelpText({ html, id }: { html: string; id: string }) {
	return (
		<div
			className="sf-help text-neutral-500 text-sm dark:text-neutral-400"
			// biome-ignore lint/security/noDangerouslySetInnerHtml: form owner's own HTML help text; mentions are HTML-escaped by resolveMentions
			dangerouslySetInnerHTML={{ __html: html }}
			id={id}
		/>
	);
}

function RequiredMark() {
	return (
		<span aria-hidden="true" className="ms-0.5 text-red-500 dark:text-red-400">
			*
		</span>
	);
}

interface LabelLayoutProps {
	children: ReactNode;
	field: FormField;
	help: string;
	helpAbove: boolean;
	helpId: string;
	labelClassName: string;
	required: boolean;
}

/** Checkbox / toggle switch / privacy policy: control first, label inline to its right, help below. */
function InlineLabelLayout({
	children,
	field,
	help,
	helpAbove,
	helpId,
	labelClassName,
	required,
}: LabelLayoutProps) {
	const isPrivacyPolicy = blockForField(field)?.id === "privacy_policy";
	return (
		<>
			{help && helpAbove ? <HelpText html={help} id={helpId} /> : null}
			<label className="flex items-center gap-2" htmlFor={field.id}>
				{children}
				{field.hide_field_name ? null : (
					<span className={labelClassName}>
						{isPrivacyPolicy ? (
							<PrivacyPolicyLabel field={field} />
						) : (
							field.name
						)}
						{required ? <RequiredMark /> : null}
					</span>
				)}
			</label>
			{help && !helpAbove ? <HelpText html={help} id={helpId} /> : null}
		</>
	);
}

/** Every other field: label above, then help, then the control. */
function StackedLabelLayout({
	children,
	field,
	help,
	helpAbove,
	helpId,
	labelClassName,
	required,
}: LabelLayoutProps) {
	return (
		<>
			{field.hide_field_name ? null : (
				<label className={labelClassName} htmlFor={field.id}>
					{field.name}
					{required ? <RequiredMark /> : null}
				</label>
			)}
			{help && helpAbove ? <HelpText html={help} id={helpId} /> : null}
			{children}
			{help && !helpAbove ? <HelpText html={help} id={helpId} /> : null}
		</>
	);
}

/** Classic "side labels": label in a narrow left column, everything else to its right (stacked on narrow forms). */
function SideLabelLayout({
	children,
	field,
	help,
	helpAbove,
	helpId,
	labelClassName,
	required,
}: LabelLayoutProps) {
	return (
		<>
			<div className="@md:pt-2">
				{field.hide_field_name ? null : (
					<label className={labelClassName} htmlFor={field.id}>
						{field.name}
						{required ? <RequiredMark /> : null}
					</label>
				)}
			</div>
			<div className="flex min-w-0 flex-col gap-1.5">
				{help && helpAbove ? <HelpText html={help} id={helpId} /> : null}
				{children}
				{help && !helpAbove ? <HelpText html={help} id={helpId} /> : null}
			</div>
		</>
	);
}

function pickLabelLayout(
	inlineLabel: boolean | undefined,
	sideLabels: boolean
): (props: LabelLayoutProps) => ReactNode {
	if (inlineLabel) {
		return InlineLabelLayout;
	}
	return sideLabels ? SideLabelLayout : StackedLabelLayout;
}

/** Wraps an input with its label, help text, required marker and error — classic & focused share this. */
export function FieldWrapper({
	children,
	error,
	field,
	fieldLayout,
	inlineLabel,
	mentionValues,
	presentation,
	required,
	size,
	theme,
	uppercaseLabels,
}: FieldWrapperProps) {
	const help = field.help ? resolveMentions(field.help, mentionValues) : "";
	const helpAbove = field.help_position === "above_input";
	const errorId = `${field.id}-error`;
	const helpId = `${field.id}-help`;
	// Focused mode shows the question as a page-title-sized heading (Typeform
	// style) instead of a small form label — classic keeps the compact label.
	const labelClassName =
		presentation === "focused"
			? "sf-label font-bold text-2xl text-neutral-900 tracking-tight @lg/page:text-3xl dark:text-white"
			: labelTheme({ size, theme, uppercase: uppercaseLabels });
	const sideLabels =
		presentation === "classic" && fieldLayout === "side-labels" && !inlineLabel;
	const Layout = pickLabelLayout(inlineLabel, sideLabels);
	const boxClass = sideLabels
		? "grid grid-cols-1 gap-1.5 @md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @md:gap-x-4"
		: "flex flex-col gap-1.5";

	return (
		<div
			className={`sf-field ${fieldWidthClass(field, fieldLayout)} ${ALIGN_CLASS[field.align ?? "left"] ?? ""} ${boxClass} ${presentation === "focused" ? "gap-2" : ""}`}
			data-field-id={field.id}
			data-field-name={field.source_name ?? field.name}
			data-field-type={field.type}
			data-invalid={error ? "" : undefined}
		>
			<Layout
				field={field}
				help={help}
				helpAbove={helpAbove}
				helpId={helpId}
				labelClassName={labelClassName}
				required={required}
			>
				{children}
			</Layout>
			{error ? (
				<p
					className={`sf-error break-words text-red-500 text-xs ${sideLabels ? "@md:col-start-2" : ""}`}
					id={errorId}
					role="alert"
				>
					{error}
				</p>
			) : null}
		</div>
	);
}
