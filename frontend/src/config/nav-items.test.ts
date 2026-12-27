import { describe, expect, it } from 'vitest';
import { visibleNavItems } from './nav-items';

describe('visibleNavItems', () => {
  const links = [
    { url: '/channels', teamOnly: false },
    { url: '/projects', teamOnly: true },
    { url: '/project/playground' },
  ];

  it('keeps everyday features and hides team-only links in personal mode', () => {
    expect(visibleNavItems(links, 'personal').map((item) => item.url)).toEqual(['/channels', '/project/playground']);
  });

  it('keeps all available links in team or unset mode', () => {
    expect(visibleNavItems(links, 'team')).toEqual(links);
    expect(visibleNavItems(links, null)).toEqual(links);
  });
});
