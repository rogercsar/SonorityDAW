import { useEffect, useState } from 'react';
import { resolveDesktopVideoUrl } from '../services/desktopStorage';

const DESKTOP_VIDEO_PREFIX = 'desktop-video:';

export function useResolvedDesktopVideoUrl(uri: string): string {
  const isDesktopVideo = uri.startsWith(DESKTOP_VIDEO_PREFIX);
  const [source, setSource] = useState(isDesktopVideo ? '' : uri);

  useEffect(() => {
    let isActive = true;
    setSource(isDesktopVideo ? '' : uri);

    resolveDesktopVideoUrl(uri).then((resolved) => {
      if (isActive) setSource(resolved);
    });

    return () => {
      isActive = false;
    };
  }, [isDesktopVideo, uri]);

  return source;
}
