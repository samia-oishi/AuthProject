import type { ReactNode } from 'react';

/** A white box with a title. The /profile page is a column of these. */
export function Card({
  title,
  description,
  children,
  testId,
  tone = 'normal',
}: {
  title: string;
  description?: string;
  children: ReactNode;
  testId?: string;
  tone?: 'normal' | 'danger';
}) {
  return (
    <section
      data-testid={testId}
      aria-label={title}
      className={`rounded-xl border bg-surface p-6 ${tone === 'danger' ? 'border-danger/40' : 'border-line'}`}
    >
      <h2 className={`text-lg font-semibold ${tone === 'danger' ? 'text-danger' : ''}`}>{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
