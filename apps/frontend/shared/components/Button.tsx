import Link from 'next/link';
import type { ComponentProps } from 'react';

/** The look of every button. "primary" = the main action, "danger" = destructive. */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-strong',
  secondary: 'border border-line bg-surface text-ink hover:bg-canvas',
  ghost: 'text-brand hover:bg-brand-soft',
  danger: 'bg-danger text-white hover:opacity-90',
};

const COMMON_CLASSES =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ' +
  'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

function classesFor(variant: Variant, extra?: string) {
  return [COMMON_CLASSES, VARIANTS[variant], extra].filter(Boolean).join(' ');
}

/** A real <button>. Defaults to type="button" so it never submits a form by accident. */
export function Button({
  variant = 'primary',
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { variant?: Variant }) {
  return <button type={type} className={classesFor(variant, className)} {...props} />;
}

/** A link that looks like a button (for navigation, not actions). */
export function ButtonLink({
  variant = 'primary',
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={classesFor(variant, className)} {...props} />;
}
