import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { routeDocumentTitle } from './route-titles';

export function RouteTitleSync() {
  const location = useLocation();

  useEffect(() => {
    document.title = routeDocumentTitle(location.pathname);
  }, [location.pathname]);

  return null;
}
