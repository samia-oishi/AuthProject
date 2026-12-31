'use client';

import { useState, type ComponentProps } from 'react';
import { TextField } from './TextField';

/** A TextField for passwords, with a Show/Hide button. */
export function PasswordField(props: Omit<ComponentProps<typeof TextField>, 'type' | 'trailing'>) {
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Hide ${props.label.toLowerCase()}` : `Show ${props.label.toLowerCase()}`}
          aria-pressed={visible}
          className="rounded px-2 py-1 text-xs font-medium text-brand hover:bg-brand-soft"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      }
    />
  );
}
