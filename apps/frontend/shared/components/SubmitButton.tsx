import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';

/** The submit button of every form: disabled while the request is on its way (no double submits). */
export function SubmitButton({
  pending,
  pendingText,
  children,
  disabled,
  ...props
}: ComponentProps<typeof Button> & { pending: boolean; pendingText: string }) {
  return (
    <Button type="submit" disabled={pending || disabled} aria-busy={pending} {...props}>
      {pending ? pendingText : children}
    </Button>
  );
}
