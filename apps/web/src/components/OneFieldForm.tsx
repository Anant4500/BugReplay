import { useState, type FormEvent, type HTMLInputTypeAttribute } from 'react';
import type { z } from 'zod';
import { toErrorResponse } from '../lib/api.ts';
import { Button } from './Button.tsx';
import { Field } from './Field.tsx';

interface OneFieldFormProps {
  label: string;
  submitLabel: string;
  schema: z.ZodType<string, string>;
  /** Saves the checked value. If it fails, the form shows why and keeps the text. */
  onSave: (value: string) => Promise<unknown>;
  type?: HTMLInputTypeAttribute;
  hint?: string;
  placeholder?: string;
  initialValue?: string;
  look?: 'primary' | 'secondary' | 'danger';
}

export function OneFieldForm(props: OneFieldFormProps) {
  const { label, submitLabel, schema, onSave, type = 'text', hint, placeholder } = props;
  const { initialValue, look = 'secondary' } = props;
  const [value, setValue] = useState(initialValue ?? '');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const input = event.currentTarget.querySelector('input');
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      input?.focus();
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      await onSave(parsed.data);
      // A form that edits a value keeps it. A form that adds something is ready for the next one.
      setValue(initialValue === undefined ? '' : parsed.data);
    } catch (caught) {
      const { error: message, fields } = toErrorResponse(caught);
      setError(Object.values(fields ?? {})[0] ?? message);
      input?.focus();
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex flex-wrap items-start gap-3"
    >
      <Field
        label={label}
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        error={error}
        hint={hint}
        onChange={(event) => setValue(event.target.value)}
      />
      <Button type="submit" look={look} disabled={pending} className="mt-[1.6rem]">
        {submitLabel}
      </Button>
    </form>
  );
}
