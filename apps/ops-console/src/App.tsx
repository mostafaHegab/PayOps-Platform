import { SiteFooter, SiteHeader } from './components/layout';
import { HomePage } from './features/home/HomePage';

/**
 * The page shell: header, the home page, footer. No router yet: this is the only page.
 */
export default function App() {
  return (
    <>
      <SiteHeader />
      <main>
        <HomePage />
      </main>
      <SiteFooter />
    </>
  );
}
