import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface ModalDialogProps {
  /** Controls whether the modal dialog is open in the browser top layer */
  isOpen: boolean;
  /** Invoked whenever the dialog closes (close button, Esc, or backdrop light-dismiss) */
  onClose: () => void;
  /** Visible dialog heading text */
  title: string;
  heading?: 'h1' | 'h2';
  /** Optional precinct form code badge shown above the title (e.g. "BRIEFING DD-99") */
  eyebrow?: string;
  /** Dialog body content */
  children: ReactNode;
}

function isPointerOutsideDialog(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return false;
  }
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

/**
 * Accessible NYPD 99th Precinct modal built on the native `<dialog>` element:
 * - Promotes to the top layer via `showModal()` (native focus containment, Esc, and focus return)
 * - Uses declarative `closedby="any"` for backdrop light-dismiss where supported
 * - Attaches a press-and-release outside-bounds pointer fallback when `closedBy` is unsupported (Safari/WebKit)
 */
export function ModalDialog({
  isOpen,
  onClose,
  title,
  heading: Heading = 'h1',
  eyebrow,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();

  // Synchronize React `isOpen` prop with imperative `showModal()` / `close()`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Listen for native `close` events (Esc key, mobile back gesture, closedby="any", or button close)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleNativeClose);
    return () => {
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, []);

  // Zero-dependency light-dismiss fallback for browsers without native `HTMLDialogElement.prototype.closedBy`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }

    let pressedOutside = false;

    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isPointerOutsideDialog(event, dialog);
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isPointerOutsideDialog(event, dialog)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-lg border-2 border-precinct-navy bg-precinct-manila p-0 text-precinct-ink shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b-2 border-precinct-gold bg-precinct-navy px-5 py-4 text-precinct-manila">
        <div>
          {eyebrow ? (
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-precinct-evidence">
              {eyebrow}
            </p>
          ) : null}
          <Heading
            id={titleId}
            className="text-xl font-bold tracking-tight"
            style={{ fontFamily: 'var(--font-precinct-header)' }}
          >
            {title}
          </Heading>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close dialog"
          className="tactile-btn touch-target inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded border border-precinct-evidence/40 bg-precinct-navy-dark/70 text-precinct-manila hover:border-precinct-evidence hover:bg-precinct-navy-dark"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[75vh] overflow-y-auto px-5 py-5">{children}</div>
    </dialog>
  );
}
