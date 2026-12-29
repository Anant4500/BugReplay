import { useState } from 'react';
import { toErrorResponse } from '../lib/api.ts';
import { Button } from './Button.tsx';

interface ConfirmButtonProps {
  label: string;
  /** What will happen, so the user can decide. */
  warning: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => Promise<unknown>;
}

/** Asks before doing something that is hard to undo. */
export function ConfirmButton(props: ConfirmButtonProps) {
  const { label, warning, confirmLabel, cancelLabel, onConfirm } = props;
  const [step, setStep] = useState<'start' | 'asking' | 'cancelled'>('start');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function confirm() {
    setPending(true);
    setError(undefined);
    try {
      await onConfirm();
      setStep('cancelled');
    } catch (caught) {
      setError(toErrorResponse(caught).error);
    } finally {
      setPending(false);
    }
  }

  if (step !== 'asking') {
    // Keyboard users return to where they were after closing the question.
    return (
      <Button autoFocus={step === 'cancelled'} onClick={() => setStep('asking')}>
        {label}
      </Button>
    );
  }

  return (
    <div role="group" aria-label={label} className="max-w-2xl rounded-lg border border-danger p-4">
      <p>{warning}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button look="danger" disabled={pending} onClick={() => void confirm()}>
          {confirmLabel}
        </Button>
        <Button autoFocus disabled={pending} onClick={() => setStep('cancelled')}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}
