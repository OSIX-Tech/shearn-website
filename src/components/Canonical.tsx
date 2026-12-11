import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export const SITE_URL = 'https://weshearn.com';

// index.html is the shell for every SPA route, so a fixed canonical there would point
// /socratic, /condiciones… at the home page. Google reads a canonical injected by JS
// when the original HTML has none, which is the case here.
const Canonical: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = SITE_URL + pathname;
  }, [pathname]);

  return null;
};

export default Canonical;
