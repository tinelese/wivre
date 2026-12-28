// URL order is also the fallback order for restricted accounts.
export const families: Record<string, string[]> = {
  studio: ['/project/playground', '/project/prompts'],
  activity: ['/project/requests', '/project/traces', '/project/threads'],
  usage: ['/analytics', '/project/usage-stats'],
  connect: ['/channels', '/models'],
  team: ['/projects', '/project/users', '/project/roles'],
  accounts: ['/users', '/roles'],
  policy: ['/prompt-protection-rules', '/data-storages'],
};

export const daily = ['/', 'studio', 'activity', 'usage'];
export const resources = ['connect', '/project/api-keys', '/plugins', 'policy'];
export const teamTasks = ['team', 'accounts'];

export function matchesRoute(path: string, url: string) {
  return path === url || (url !== '/' && path.startsWith(url + '/'));
}

export function taskSection(url: string) {
  const contains = (keys: string[]) => keys.some(key => (families[key] ?? [key]).includes(url));
  if (contains(daily)) return 'workspace';
  if (contains(teamTasks)) return 'teamSpace';
  return 'gateway';
}
