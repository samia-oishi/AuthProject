import { useId, type ComponentProps, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from 'cn';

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
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={inputId}>{label}</Label>
      <div className="relative">
        <Input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn('bg-card', trailing && 'pr-20', className)}
          {...inputProps}
        />
        {trailing && <div className="absolute inset-y-0 right-2 flex items-center">{trailing}</div>}
      </div>
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
