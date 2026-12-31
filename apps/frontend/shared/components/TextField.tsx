import { useId, type ComponentProps, type ReactNode } from 'react';

type TextFieldProps = ComponentProps<'input'> & {
  label: string;
  /** The error under the field (from zod or from the backend). */
  error?: string;
  /** A small grey help text under the field. */
  hint?: ReactNode;
  /** Something to show inside the field on the right (the password field's Show button). */
  trailing?: ReactNode;
};

/**
 * A label + input + error message, wired up for screen readers:
 *  - the <label> is tied to the input (clicking it focuses the input)
 *  - aria-invalid tells assistive tech the value is wrong
 *  - aria-describedby makes the error/hint be read together with the field
 * Works with react-hook-form: <TextField {...register('email')} label="Email" />.
 */
export function TextField({ label, error, hint, trailing, id, className, ...inputProps }: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[
            'w-full rounded-lg border bg-surface px-3 py-2 text-md outline-none',
            'focus:border-brand focus:ring-2 focus:ring-brand/20',
            error ? 'border-danger' : 'border-line',
            trailing ? 'pr-20' : '',
            className ?? '',
          ].join(' ')}
          {...inputProps}
        />
        {trailing && <div className="absolute inset-y-0 right-2 flex items-center">{trailing}</div>}
      </div>
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
