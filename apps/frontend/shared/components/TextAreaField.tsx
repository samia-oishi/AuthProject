import { useId, type ComponentProps } from 'react';

/** Like TextField, but for several lines of text (the bio). */
export function TextAreaField({
  label,
  error,
  hint,
  id,
  ...props
}: ComponentProps<'textarea'> & { label: string; error?: string; hint?: string }) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fieldId} className="text-sm font-medium">
        {label}
      </label>
      <textarea
        id={fieldId}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`w-full rounded-lg border bg-surface px-3 py-2 text-md outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${error ? 'border-danger' : 'border-line'}`}
        {...props}
      />
      {hint && !error && (
        <p id={`${fieldId}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${fieldId}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
