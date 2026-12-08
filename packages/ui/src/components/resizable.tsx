import { cn } from "@StryveForms/ui/lib/utils";
import type { LayoutStorage } from "react-resizable-panels";
import * as ResizablePrimitive from "react-resizable-panels";

function ResizablePanelGroup({
	className,
	...props
}: ResizablePrimitive.GroupProps) {
	return (
		<ResizablePrimitive.Group
			className={cn(
				"flex h-full w-full aria-[orientation=vertical]:flex-col",
				className
			)}
			data-slot="resizable-panel-group"
			{...props}
		/>
	);
}

function ResizablePanel({ ...props }: ResizablePrimitive.PanelProps) {
	return <ResizablePrimitive.Panel data-slot="resizable-panel" {...props} />;
}

function ResizableHandle({
	withHandle,
	className,
	...props
}: ResizablePrimitive.SeparatorProps & {
	withHandle?: boolean;
}) {
	return (
		<ResizablePrimitive.Separator
			className={cn(
				"relative flex w-px items-center justify-center bg-border ring-offset-background after:absolute after:inset-y-0 after:left-1/2 after:w-1 after:-translate-x-1/2 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:left-0 aria-[orientation=horizontal]:after:h-1 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:translate-x-0 aria-[orientation=horizontal]:after:-translate-y-1/2 [&[aria-orientation=horizontal]>div]:rotate-90",
				className
			)}
			data-slot="resizable-handle"
			{...props}
		>
			{withHandle && (
				<div className="z-10 flex h-6 w-1 shrink-0 rounded-lg bg-border" />
			)}
		</ResizablePrimitive.Separator>
	);
}

export type {
	LayoutStorage,
	PanelImperativeHandle,
} from "react-resizable-panels";
// Re-exported so consumers can persist layouts (`useDefaultLayout`) and drive
// collapse/expand imperatively (`PanelImperativeHandle`) without taking a
// direct dependency on `react-resizable-panels` themselves.
export { useDefaultLayout } from "react-resizable-panels";

/**
 * `localStorage` wrapped in try/catch for `useDefaultLayout`'s `storage`
 * prop. Private browsing, a blocked/full storage quota, or a disabled-
 * storage browser setting can make `getItem`/`setItem` throw; that must
 * only skip remembering the panel layout, never crash the resize.
 */
export const safeLocalStorage: LayoutStorage = {
	getItem(key) {
		try {
			return window.localStorage.getItem(key);
		} catch {
			return null;
		}
	},
	setItem(key, value) {
		try {
			window.localStorage.setItem(key, value);
		} catch {
			// Ignore — the layout just won't be remembered this session.
		}
	},
};

export { ResizableHandle, ResizablePanel, ResizablePanelGroup };
