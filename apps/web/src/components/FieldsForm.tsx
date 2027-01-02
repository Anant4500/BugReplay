import { useRef, useState, type FormEvent } from 'react';
import type { z } from 'zod';
import { toErrorResponse } from '../lib/api.ts';
import { Button } from './Button.tsx';
import { Field } from './Field.tsx';

interface FieldsFormProps<T> {
  fields: { name: string; label: string; type: string; autoComplete: string; hint?: string }[];
  schema: z.ZodType<T>;
  submitLabel: string;
  pendingLabel: string;
  /** Sends the checked values. If it fails, the form shows why, at the right field if possible. */
  onSave: (values: T) => Promise<unknown>;
}

/** A form with several fields under each other, such as an email and a password. */
export function FieldsForm<T>(props: FieldsFormProps<T>) {
  const { fields, schema, submitLabel, pendingLabel, onSave } = props;
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function showFieldErrors(next: Record<string, string>) {
    setErrors(next);
    const first = fields.find(({ name }) => next[name]);
    if (first) form.current?.querySelector<HTMLInputElement>(`[name=${first.name}]`)?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    setErrors({});

    const parsed = schema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      showFieldErrors(next);
      return;
    }

    setPending(true);
    try {
      await onSave(parsed.data);
    } catch (error) {
      const { error: message, fields: serverFields } = toErrorResponse(error);
      if (serverFields && Object.keys(serverFields).length > 0) showFieldErrors(serverFields);
      else setProblem(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={form} noValidate onSubmit={(event) => void submit(event)} className="space-y-5">
      {fields.map((field) => (
        <Field key={field.name} {...field} error={errors[field.name]} />
      ))}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      <Button type="submit" look="primary" disabled={pending} className="min-h-11 w-full">
        {pending ? pendingLabel : submitLabel}
      </Button>
    </form>
  );
}
