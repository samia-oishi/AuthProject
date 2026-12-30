'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

type DialogProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  /** Called when the user presses Esc. Decide there whether to close. */
  onEscape: () => void;
  testId?: string;
};

/**
 * A modal window, built on the browser's own <dialog> element. showModal() gives us for free:
 *  - everything behind it can't be clicked or tabbed to (focus stays inside)
 *  - focus moves into the dialog (to the element with autoFocus)
 *  - Esc fires a "cancel" event (we stop the automatic close and call onEscape instead)
 */
export function Dialog({ open, title, children, onEscape, testId }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Keep the real <dialog> in step with the `open` prop.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    // Next.js keeps a page you left alive but hidden. An open dialog there would still block
    // clicks on the page you went to, so close it on the way out (it reopens if you come back).
    return () => dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid={testId}
      onCancel={(event) => {
        event.preventDefault(); // don't close by itself…
        onEscape(); // …let the parent decide
      }}
      onClose={() => {
        // Chrome closes a dialog by force on a second Esc in a row. If it should still be open, reopen it.
        const dialog = ref.current; // null when the page itself was left
        if (!open || !dialog || dialog.open) return;
        dialog.showModal();
        onEscape();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-6 text-ink shadow-xl backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="mb-4 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
