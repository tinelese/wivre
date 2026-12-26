import { useId, type SVGProps } from 'react';
import { cn } from '@/lib/utils';

// The supplied line art uses its red channel for alpha. Keep the background clear.
export function WivreLogo({ className, ...props }: SVGProps<SVGSVGElement>) {
  const filterId = useId().replace(/:/g, '');
  return (
    <svg viewBox='0 0 1254 1254' aria-label='Wivre' role='img' className={cn('size-8', className)} {...props}>
      <defs><filter id={filterId} colorInterpolationFilters='sRGB'><feColorMatrix type='matrix' values='0 0 0 0 1  0 0 0 0 .14  0 0 0 0 .08  1 0 0 0 0' /></filter></defs>
      <image href={new URL('../assets/wivre-stroke.png', import.meta.url).href} width='1254' height='1254' filter={`url(#${filterId})`} />
    </svg>
  );
}
