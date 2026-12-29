// URL order is also the fallback order for restricted accounts.
export const families: Record<string, string[]> = {
  studio: ['/project/playground', '/project/prompts'],
  activity: ['/project/requests', '/project/traces', '/project/threads'],
  usage: ['/analytics', '/project/usage-stats'],
  connect: ['/channels', '/models'],
  team: ['/projects', '/project/users', '/project/roles'],
  accounts: ['/users', '/roles'],
};

export const daily = ['/', 'studio', 'activity', 'usage'];
export const resources = ['connect', '/project/api-keys', '/plugins'];
export const teamTasks = ['team', 'accounts'];

export function matchesRoute(path: string, url: string) {
  return path === url || (url !== '/' && path.startsWith(url + '/'));
}

const routeOrder = [ ...daily, ...resources, ...teamTasks ].flatMap(key => families[key] ?? [key]);
export function taskOrder(url: string) {
  const index = routeOrder.indexOf(url);
  return index === -1 ? routeOrder.length : index;
}

export function taskSection(url: string) {
  const contains = (keys: string[]) => keys.some(key => (families[key] ?? [key]).includes(url));
  if (contains(daily)) return 'workspace';
  if (contains(teamTasks)) return 'teamSpace';
  return 'gateway';
}

export function sameTask(path: string, url: string) {
  const group = Object.values(families).find(routes => routes.includes(url));
  return (group ?? [url]).some(route => matchesRoute(path, route));
}

export const destinationLabels: Record<string, string> = {
  '/': 'wivre.home',
  '/project/playground': 'wivre.workbench',
  '/analytics': 'wivre.gatewayUsage',
  '/project/usage-stats': 'wivre.projectUsage',
  '/channels': 'wivre.upstream',
  '/models': 'wivre.routing',
};

export const shortcutLimit = 6;
export const initialShortcuts = (team: boolean) => team
  ? ['/', 'team', 'activity', 'connect', '/project/api-keys', 'usage']
  : ['/', 'connect', 'activity', '/project/api-keys', 'studio'];
