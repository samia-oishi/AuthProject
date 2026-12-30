import type { ReactNode } from 'react';

type Tone = 'danger' | 'success' | 'info';

const TONES: Record<Tone, string> = {
  danger: 'border-danger/30 bg-danger-soft text-danger',
  success: 'border-success/30 bg-success-soft text-success',
  info: 'border-brand/30 bg-brand-soft text-brand-strong',
};

/**
 * A coloured message box. role="alert" makes screen readers read errors out loud as soon as they
 * appear; "status" is the polite version for good news.
 */
export function Alert({ tone, children, testId }: { tone: Tone; children: ReactNode; testId?: string }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      data-testid={testId}
      className={`rounded-lg border px-4 py-3 text-sm ${TONES[tone]}`}
    >
      {children}
    </div>
  );
}
