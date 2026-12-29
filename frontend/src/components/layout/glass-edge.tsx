import { useEffect, useId, useRef } from 'react';
import { useExperience } from '@/stores/experience';

// Draw the normals once per settled surface size. No page pixels are read or
// copied. The SVG only displaces pixels behind this surface, never its labels.
function edgeMap(width: number, height: number, radius: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.createImageData(width, height);
  const r = Math.min(radius, width / 2, height / 2);
  const rim = Math.min(14, width / 3, height / 3);
  for (let y = 0; y < height; y++) {
    const dy = Math.min(y + 0.5, height - y - 0.5);
    for (let x = 0; x < width; x++) {
      const dx = Math.min(x + 0.5, width - x - 0.5);
      const offset = (y * width + x) * 4;
      image.data[offset] = 128;
      image.data[offset + 1] = 128;
      image.data[offset + 3] = 255;
      if (Math.min(dx, dy) >= Math.max(rim, r)) continue;
      const corner = dx < r && dy < r;
      const norm = corner ? Math.hypot(r - dx, r - dy) : 1;
      const inset = corner ? r - norm : Math.min(dx, dy);
      if (inset <= 0 || inset >= rim) continue;
      const t = inset / rim;
      const power = (118 * Math.sin(Math.PI * t) * (1 - t)) / norm;
      const nx = corner ? r - dx : dx < dy ? 1 : 0;
      const ny = corner ? r - dy : dx < dy ? 0 : 1;
      image.data[offset] += (x < width / 2 ? 1 : -1) * nx * power;
      image.data[offset + 1] += (y < height / 2 ? 1 : -1) * ny * power;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function GlassEdge() {
  if (typeof document === 'undefined' || document.documentElement.dataset.renderer === 'android-webview') return null;
  return <RefractiveEdge />;
}

function RefractiveEdge() {
  const id = 'wivre-rim-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const image = useRef<SVGFEImageElement>(null);
  const opaque = useExperience((state) => state.opaque);
  useEffect(() => {
    const node = image.current;
    const panel = node?.ownerSVGElement?.parentElement;
    if (!node || !panel || opaque || !window.ResizeObserver || !window.SVGFEDisplacementMapElement ||
      !window.CSS?.supports('backdrop-filter', 'url(#glass) blur(12px)')) return;
    const reduce = window.matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
    let lastSize = '';
    let timeout = 0;
    function reset() {
      panel?.style.removeProperty('--wivre-lens');
      panel?.removeAttribute('data-refraction');
      node?.removeAttribute('href');
      lastSize = '';
    }
    const paint = () => {
      if (reduce.matches || document.hidden) return;
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      if (width < 16 || height < 16 || width * height > 384_000) return reset();
      const radius = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0;
      const size = [width, height, radius].join('/');
      if (lastSize === size) return;
      try {
        const map = edgeMap(width, height, radius);
        if (!map) return reset();
        node.setAttribute('href', map);
        panel.style.setProperty('--wivre-lens', 'url("#' + id + '")');
        panel.setAttribute('data-refraction', '');
        lastSize = size;
      } catch {
        // Restricted canvas access or memory pressure leaves the blur intact.
        reset();
      }
    };
    const schedule = () => {
      clearTimeout(timeout);
      if (reduce.matches) return reset();
      if (!document.hidden) timeout = window.setTimeout(paint, 100);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(panel);
    reduce.addEventListener('change', schedule);
    document.addEventListener('visibilitychange', schedule);
    return () => {
      observer.disconnect();
      reduce.removeEventListener('change', schedule);
      document.removeEventListener('visibilitychange', schedule);
      clearTimeout(timeout);
      reset();
    };
  }, [id, opaque]);
  return (
    // Chromium resolves feImage percentages against the SVG viewport.
    // A zero-sized SVG drops the map and translates the entire backdrop.
    <svg width='100%' height='100%' aria-hidden='true' focusable='false' className='pointer-events-none absolute inset-0 overflow-hidden'>
      <defs>
        <filter id={id} x='0' y='0' width='100%' height='100%' colorInterpolationFilters='sRGB'>
          <feImage ref={image} width='100%' height='100%' result='surface' preserveAspectRatio='none' />
          <feDisplacementMap in='SourceGraphic' in2='surface' scale={34} xChannelSelector='R' yChannelSelector='G' />
        </filter>
      </defs>
    </svg>
  );
}
