import { useId } from 'react';
import './volcanic-flow.css';

// A small set of contours shared by the entry screen and the workspace.
// Only the two groups move. The drawing needs no timers, canvas or input listeners.
export function VolcanicFlow({ className = '' }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const fill = 'url(#' + id + '-basalt)';
  const edge = 'url(#' + id + '-ember)';
  const ridge = 'M-100 168 C85 181 128 78 292 115 S526 79 688 63 S863 25 995 1';
  const river = 'M-100 202 C35 260 112 142 252 155 S420 208 566 124 S777 130 879 52 L1010 4';
  return (
    <svg aria-hidden='true' focusable='false' viewBox='0 0 840 300' preserveAspectRatio='none' className={'wivre-flow ' + className}>
      <defs>
        <linearGradient id={id + '-basalt'} x1='0' x2='0.1' y1='0' y2='1'>
          <stop stopColor='#f74620' stopOpacity='.84' />
          <stop offset='.36' stopColor='#852016' stopOpacity='.44' />
          <stop offset='.81' stopColor='#170f13' stopOpacity='.98' />
        </linearGradient>
        <linearGradient id={id + '-ember'} x1='0' x2='1' y1='0' y2='.12'>
          <stop stopColor='#b50d02' />
          <stop offset='.18' stopColor='#ff5122' />
          <stop offset='.3' stopColor='#ffb26f' />
          <stop offset='.47' stopColor='#e43112' />
          <stop offset='.7' stopColor='#ff8546' />
          <stop offset='.9' stopColor='#ff3914' />
          <stop offset='1' stopColor='#8b1c19' />
        </linearGradient>
      </defs>
      <g className='wivre-flow-ridge'>
        <path fill={fill} opacity='.54' d={ridge + ' V380 H-100Z'} />
        {Array.from({ length: 14 }, (_, i) => (
          <path key={i} d={ridge} transform={'translate(' + (i * 2) + ' ' + (i * 4 - 22) + ')'}
            stroke={edge} opacity={i === 6 ? 0.9 : 0.23} strokeWidth={i === 6 ? 1.6 : 0.75} fill='none' />
        ))}
      </g>
      <g className='wivre-flow-river'>
        <path fill={fill} d={river + ' V380 H-100Z'} />
        {Array.from({ length: 18 }, (_, i) => (
          <path key={i} d={river} transform={'translate(' + (-i * 3) + ' ' + (i * 3 - 9) + ')'}
            stroke={edge} opacity={i === 3 ? 1 : 0.4 - 0.019 * i} strokeWidth={i === 3 ? 2.5 : 1} fill='none' />
        ))}
        <path d='M-100 295 C170 171 259 282 456 175 S720 220 970 92 V395 H-100Z' fill='#100d10' opacity='.84' />
        <path d='M-100 295 C170 171 259 282 456 175 S720 220 970 92' fill='none' stroke={edge} strokeWidth='1.5' />
      </g>
    </svg>
  );
}
