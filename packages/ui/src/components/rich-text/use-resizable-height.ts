import { useCallback, useRef, useState } from "react";

/**
 * Drags the content area taller/shorter. Starts in "auto-grow" mode
 * (`customHeight` undefined); once the user drags the handle we switch to a
 * fixed, scrollable height clamped between `minHeight` and `maxHeight`.
 */
export function useResizableHeight(minHeight: number, maxHeight: number) {
	const [customHeight, setCustomHeight] = useState<number | undefined>(
		undefined
	);
	const dragRef = useRef<{ startHeight: number; startY: number } | null>(null);

	const handleResizeStart = useCallback(
		(event: React.PointerEvent) => {
			event.preventDefault();
			dragRef.current = {
				startHeight: customHeight ?? minHeight,
				startY: event.clientY,
			};
			const onMove = (moveEvent: PointerEvent) => {
				if (!dragRef.current) {
					return;
				}
				const delta = moveEvent.clientY - dragRef.current.startY;
				const next = Math.min(
					maxHeight,
					Math.max(minHeight, dragRef.current.startHeight + delta)
				);
				setCustomHeight(next);
			};
			const onUp = () => {
				dragRef.current = null;
				window.removeEventListener("pointermove", onMove);
				window.removeEventListener("pointerup", onUp);
			};
			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerup", onUp);
		},
		[customHeight, minHeight, maxHeight]
	);

	return { customHeight, handleResizeStart };
}
