import { create } from 'zustand';
import { getBasePath } from '@/lib/app-path';

// The gateway embeds its track in the entry page. A saved preference always wins.
const includeBeta = typeof document !== 'undefined' && document.querySelector('meta[name="wivre-release-track"]')?.getAttribute('content') === 'beta';
const defaults = { includeBeta, opaque: false, reduce: false, checkUpdates: true, longMessages: false, showQuota: false, showPlugins: false, showName: true };
type Preferences = typeof defaults;
const key = 'wivre:' + getBasePath() + ':experience';
function load() {
  const result = {...defaults};
  try {
    const input: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (input && typeof input==='object') {
      for(const name of Object.keys(defaults) as (keyof Preferences)[]) {
        const value = Reflect.get(input,name);
        if(typeof value==='boolean') result[name]=value;
      }
    }
  } catch { /* use defaults in restricted browser contexts */ }
  return result;
}
function apply(settings:Preferences) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('wivre-solid',settings.opaque);
  document.documentElement.classList.toggle('wivre-still',settings.reduce);
}
const initial=load();
apply(initial);
export const useExperience=create<Preferences & { update: (changes:Partial<Preferences>)=>void }>((set)=>({
  ...initial,
  update: changes => set(current=>{
    const next={...current,...changes};
    apply(next);
    try {localStorage.setItem(key,JSON.stringify(next));} catch { /* apply for this visit */ }
    return next;
  }),
}));
