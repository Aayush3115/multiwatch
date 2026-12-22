const FOLLOWING_PATH_PATTERN = /^\/directory\/following(\/.*)?$/i;

export function isTwitchFollowingPage(pathname: string): boolean {
  return FOLLOWING_PATH_PATTERN.test(pathname);
}

export function formatViewerCount(count: number): string {
  if (count >= 1_000_000) {
    const value = count / 1_000_000;
    return `${value >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')}M`;
  }

  if (count >= 1_000) {
    const value = count / 1_000;
    return `${value >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')}K`;
  }

  return String(count);
}

export function findFollowingMountAnchor(): Element | null {
  const selectors = [
    '[data-a-target="root-scroller"]',
    'main [role="region"]',
    'main',
  ];

  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (element) {
      return element;
    }
  }

  return null;
}
