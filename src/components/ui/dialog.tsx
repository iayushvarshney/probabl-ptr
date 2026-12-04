"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { XIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

// Shared modal chrome. Base UI supplies the behaviour the hand-rolled
// overlays were missing: role="dialog" + aria-modal, labelled by the title,
// focus moved in and trapped, Escape to close, focus returned to the opener
// on close, and page scroll locked underneath.
//
// Motion: enter only (fade + slight scale, 200ms ease-out). There's no exit
// transition on purpose: callers render the body from state that is cleared
// on close, so the popup unmounts immediately instead of animating empty.

const BACKDROP_CLASSES =
  "fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 ease-out data-[starting-style]:opacity-0 motion-reduce:transition-none";

const POPUP_CLASSES =
  "fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl bg-white shadow-lg outline-none transition-[opacity,scale] duration-200 ease-out data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none";

const SIZE_CLASSES = {
  sm: "max-w-sm",
  md: "max-w-lg",
} as const;

export function Modal({
  open,
  onClose,
  title,
  description,
  size = "md",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  size?: keyof typeof SIZE_CLASSES;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={BACKDROP_CLASSES} />
        <Dialog.Popup className={cn(POPUP_CLASSES, SIZE_CLASSES[size])}>
          <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-3">
            <div className="min-w-0">
              <Dialog.Title className="text-base font-semibold text-zinc-900">{title}</Dialog.Title>
              {description && (
                <Dialog.Description className="mt-0.5 text-xs text-zinc-500">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              aria-label="Close"
              className="-mt-1.5 -mr-2 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
            >
              <XIcon className="h-5 w-5" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Confirmation for destructive or hard-to-undo actions. Uses alertdialog
 * semantics (no click-outside dismiss) and puts initial focus on Cancel, so
 * a stray Enter never confirms. While `pending`, it can't be dismissed.
 */
export function ConfirmDialog({
  open,
  onCancel,
  onConfirm,
  title,
  description,
  confirmLabel,
  pendingLabel,
  pending = false,
  error,
  tone = "danger",
  confirmIcon,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  pendingLabel?: string;
  pending?: boolean;
  error?: string | null;
  tone?: "danger" | "default";
  confirmIcon?: React.ReactNode;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && !pending && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={BACKDROP_CLASSES} />
        <AlertDialog.Popup className={cn(POPUP_CLASSES, SIZE_CLASSES.sm, "p-6")}>
          <AlertDialog.Title className="mb-2 text-base font-semibold text-zinc-900">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="mb-5 text-sm text-zinc-600">
            {description}
          </AlertDialog.Description>
          {error && (
            <p role="alert" className="mb-3 text-sm text-red-600">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <AlertDialog.Close
              disabled={pending}
              className="cursor-pointer rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </AlertDialog.Close>
            <button
              type="button"
              onClick={onConfirm}
              disabled={pending}
              aria-busy={pending}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                tone === "danger"
                  ? "bg-red-600 text-white hover:bg-red-700"
                  : "bg-sea-buckthorn text-zinc-950 hover:bg-sea-buckthorn/90"
              )}
            >
              {confirmIcon}
              {pending ? (pendingLabel ?? `${confirmLabel}…`) : confirmLabel}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
