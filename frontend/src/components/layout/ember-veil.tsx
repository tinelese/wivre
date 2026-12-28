import { useId } from 'react';

// A pair of narrow light seams. No bitmap filters or per-frame drawing work.
export function EmberVeil() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const light = 'url(#' + id + '-heat)';
  const face = 'url(#' + id + '-face)';
  const seams = [
    'M-30 456 C44 402 37 329 148 301 S224 245 271 201',
    'M-26 706 C-8 619 55 625 91 558 C145 457 119 454 160 404 S232 351 254 283',
    'M-9 857 C69 711 79 733 181 630 S236 539 274 511',
  ];

  return (
    <svg aria-hidden='true' focusable='false' className='wivre-seams' viewBox='0 0 220 800' preserveAspectRatio='none'>
      <defs>
        <linearGradient id={id + '-heat'} x1='0' y1='.7' x2='1' y2='.22'>
          <stop stopColor='#d1200c' stopOpacity='.08' />
          <stop offset='.24' stopColor='#ff4420' stopOpacity='.28' />
          <stop offset='.41' stopColor='#ff6b40' />
          <stop offset='.51' stopColor='#ff290a' stopOpacity='.56' />
          <stop offset='.74' stopColor='#d50c00' stopOpacity='.07' />
          <stop offset='.94' stopColor='#ff5738' stopOpacity='.87' />
        </linearGradient>
        <linearGradient id={id + '-face'} x1='0' y1='0' x2='.7' y2='.6'>
          <stop stopColor='#b9160f' stopOpacity='.05' />
          <stop offset='.63' stopColor='#fa3821' stopOpacity='.32' />
          <stop offset='1' stopColor='#fc5109' stopOpacity='0' />
        </linearGradient>
      </defs>
      {seams.map((path, index) => (
        <g key={index} fill='none'>
          <path d={path + ' V920 H-32Z'} fill={face} opacity='.32' />
          {[38, 20, 9, 4, 1.4].map((width, step) => (
            <path key={width} d={path} stroke={light} strokeWidth={width} opacity={[.035, .055, .085, .17, .86][step]} />
          ))}
        </g>
      ))}
    </svg>
  );
}
