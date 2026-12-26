import { useEffect, useState } from 'react';
import type { StreamSize } from '@/lib/stream-quality';

function read(): StreamSize {
  const { innerWidth, innerHeight, devicePixelRatio } = window.parent;
  return { width: Math.round(innerWidth * devicePixelRatio), height: Math.round(innerHeight * devicePixelRatio) };
}

// Size of the page in screen pixels, which the stream follows. The HUD's own window is only its overlay.
export function useWindowSize(): StreamSize {
  const [size, setSize] = useState(read);

  useEffect(() => {
    const target = window.parent;
    const onResize = () => setSize(read());
    target.addEventListener('resize', onResize);
    return () => target.removeEventListener('resize', onResize);
  }, []);

  return size;
}
