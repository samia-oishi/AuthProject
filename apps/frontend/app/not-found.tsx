import { ButtonLink } from '@/shared/components/Button';
import { ROUTES } from '@/shared/routes';
import { ERROR_PAGE_IDS } from '@/shared/testids';

/** Shown for any URL that doesn't exist. Next.js answers it with status 404. */
export default function NotFound() {
  return (
    <section
      data-testid={ERROR_PAGE_IDS.NOT_FOUND}
      className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center"
    >
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-muted">The page you asked for doesn&apos;t exist.</p>
      <ButtonLink href={ROUTES.HOME}>Go home</ButtonLink>
    </section>
  );
}
