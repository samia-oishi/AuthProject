import { FOOTER_IDS } from '@/shared/testids';

/** The bar at the bottom of every page. */
export function AppFooter() {
  return (
    <footer data-testid={FOOTER_IDS.ROOT} className="border-t border-line bg-surface">
      <div className="mx-auto max-w-5xl px-4 py-6 text-sm text-muted">
        AuthProject · a hand-built sign-up and sign-in system
      </div>
    </footer>
  );
}
