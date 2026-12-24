import { useLayoutEffect } from 'react';
import { useI18n } from '../../i18n';
import { setLanguage } from '../../i18n/language';
import styles from './Header.module.css';

/** The button that switches between English and Arabic. It names the other language, in that language. */
export function LanguageToggle() {
  const { language, dir, t } = useI18n();
  const other = language === 'ar' ? 'en' : 'ar';

  // dir mirrors the whole page; lang picks the fonts and the screen reader's voice. A layout
  // effect runs before the browser paints, so the first frame is already the right way round.
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    document.title = t.documentTitle;
  }, [language, dir, t]);

  return (
    <button
      type="button"
      className={`${styles.iconButton} ${styles.language}`}
      lang={other}
      onClick={() => setLanguage(other)}
    >
      {other === 'ar' ? 'العربية' : 'English'}
    </button>
  );
}
