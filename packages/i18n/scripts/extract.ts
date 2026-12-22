/** Finds every text the app can show, by reading the source code. */
import { join } from "node:path";
import { Glob } from "bun";
import ts from "typescript";

const ROOT = join(import.meta.dir, "../../..");

const LABEL_MAPS = new Set(["AVAILABILITY_LABELS", "FILE_MESSAGE_LABELS"]);

/** Files whose texts are translated by whoever shows them, with `t(block.title)`. */
const LABEL_FILES = [
	"packages/api/src/services/backup/destinations.ts",
	"packages/forms/src/blocks.ts",
	"packages/forms/src/localization.ts",
	"packages/forms/src/system-variables.ts",
];
const TEMPLATE_FILES = [
	"packages/api/src/services/template-catalog.ts",
	"packages/api/src/services/templates.ts",
];
const EMAIL_LIST = "packages/emails/src/preview.ts";
const LABEL_PROPERTIES = new Set(["description", "help", "label", "title"]);
const TEMPLATE_PROPERTIES = new Set(["category", "description", "name"]);
const TRANSLATORS = new Set(["msg", "t", "tr"]);
const ERROR_CLASSES = new Set(["APIError", "TRPCError"]);
const STARTS_LIKE_LABEL = /^[“A-Z]/;

/** What the sign-in library answers; its texts aren't in our code. */
const AUTH_ERRORS = [
	"Email not verified",
	"Failed to create user",
	"Invalid code",
	"Invalid email",
	"Invalid email or password",
	"Invalid password",
	"Invalid token",
	"Password too long",
	"Password too short",
	"Session expired",
	"Too many requests. Please try again later.",
	"User already exists",
	"User already exists. Use another email.",
	"User not found",
];

type Visit = (node: ts.Node) => void;

async function walk(path: string, visit: Visit): Promise<void> {
	const text = await Bun.file(join(ROOT, path)).text();
	const file = ts.createSourceFile(
		path,
		text,
		ts.ScriptTarget.Latest,
		true,
		path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
	);
	const step = (node: ts.Node): void => {
		visit(node);
		ts.forEachChild(node, step);
	};
	step(file);
}

async function walkAll(pattern: string, visit: Visit): Promise<void> {
	const paths = [...new Glob(pattern).scanSync(ROOT)].filter(
		(path) => !path.includes(".test.")
	);
	await Promise.all(paths.map((path) => walk(path, visit)));
}

/** The texts an argument can be: `"a"`, `cond ? "a" : "b"`, `x ?? "a"`. */
function literals(node: ts.Expression): string[] {
	if (ts.isStringLiteralLike(node)) {
		return [node.text];
	}
	if (ts.isParenthesizedExpression(node)) {
		return literals(node.expression);
	}
	if (ts.isConditionalExpression(node)) {
		return [...literals(node.whenTrue), ...literals(node.whenFalse)];
	}
	if (ts.isBinaryExpression(node)) {
		return literals(node.right);
	}
	return [];
}

function propertyTexts(
	object: ts.ObjectLiteralExpression,
	names: Set<string>
): string[] {
	return object.properties.flatMap((property) =>
		ts.isPropertyAssignment(property) && names.has(property.name.getText())
			? literals(property.initializer)
			: []
	);
}

export async function extractTexts(): Promise<string[]> {
	const texts = new Set<string>(AUTH_ERRORS);
	const add = (found: string[]) => {
		for (const text of found) {
			if (text) {
				texts.add(text);
			}
		}
	};

	const calls: Visit = (node) => {
		if (
			ts.isCallExpression(node) &&
			TRANSLATORS.has(node.expression.getText()) &&
			node.arguments[0]
		) {
			add(literals(node.arguments[0]));
		}
	};
	const labels: Visit = (node) => {
		if (ts.isObjectLiteralExpression(node)) {
			add(propertyTexts(node, LABEL_PROPERTIES));
		}
		// `["title", "Form title", false]` and `add("name", field.name, "Question")`
		const list =
			(ts.isArrayLiteralExpression(node) && node.elements) ||
			(ts.isCallExpression(node) && node.arguments);
		for (const item of list || []) {
			if (ts.isStringLiteralLike(item) && STARTS_LIKE_LABEL.test(item.text)) {
				add([item.text]);
			}
		}
	};
	const templates: Visit = (node) => {
		if (
			ts.isObjectLiteralExpression(node) &&
			node.properties.some((property) => property.name?.getText() === "slug")
		) {
			add(propertyTexts(node, TEMPLATE_PROPERTIES));
		}
	};
	const emails: Visit = (node) => {
		if (
			ts.isObjectLiteralExpression(node) &&
			node.properties.some((property) => property.name?.getText() === "id")
		) {
			add(propertyTexts(node, new Set(["description", "name"])));
		}
	};
	const errors: Visit = (node) => {
		if (
			ts.isNewExpression(node) &&
			ERROR_CLASSES.has(node.expression.getText())
		) {
			for (const argument of node.arguments ?? []) {
				if (ts.isObjectLiteralExpression(argument)) {
					add(propertyTexts(argument, new Set(["message"])));
				}
			}
		}
	};
	const capabilities: Visit = (node) => {
		if (ts.isObjectLiteralExpression(node)) {
			add(propertyTexts(node, new Set(["description", "label"])));
		}
	};
	const labelMaps: Visit = (node) => {
		if (
			ts.isVariableDeclaration(node) &&
			LABEL_MAPS.has(node.name.getText()) &&
			node.initializer &&
			ts.isObjectLiteralExpression(node.initializer)
		) {
			for (const property of node.initializer.properties) {
				if (ts.isPropertyAssignment(property)) {
					add(literals(property.initializer));
				}
			}
		}
	};

	await Promise.all([
		walkAll("apps/web/src/**/*.{ts,tsx}", calls),
		walkAll("packages/ui/src/**/*.{ts,tsx}", calls),
		walkAll("packages/{api,auth}/src/**/*.ts", errors),
		walk("packages/api/src/lib/access.ts", capabilities),
		walk(EMAIL_LIST, emails),
		walk("packages/forms/src/file-messages.ts", labelMaps),
		walk("packages/forms/src/availability.ts", labelMaps),
		...LABEL_FILES.map((path) => walk(path, labels)),
		...TEMPLATE_FILES.map((path) => walk(path, templates)),
	]);
	return [...texts].sort((a, b) => a.localeCompare(b, "en"));
}
