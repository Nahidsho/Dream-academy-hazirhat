export function slugifySubdomainDraft(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
}

export function detectRequestedSchoolFromBrowser(platformDomain = 'educlouderp.in'): string | undefined {
  if (typeof window === 'undefined') return undefined;

  const params = new URLSearchParams(window.location.search);
  const querySchool = params.get('school')?.trim();
  if (querySchool) return querySchool;

  const pathMatch = /^\/s\/([a-z0-9-]{2,32})(?:\/|$)/i.exec(window.location.pathname);
  if (pathMatch?.[1]) return pathMatch[1].toLowerCase();

  const hostname = window.location.hostname.toLowerCase();
  const root = platformDomain.toLowerCase();
  if (hostname && hostname !== root && hostname.endsWith(`.${root}`)) {
    const sub = hostname.slice(0, -(root.length + 1));
    if (sub && !sub.includes('.')) return sub;
  }

  return undefined;
}

export function buildSchoolPortalLinks(subdomain: string, platformDomain = 'educlouderp.in') {
  const cleanSub = (subdomain || 'dream-academy').toLowerCase();
  const cleanDomain = (platformDomain || 'educlouderp.in').toLowerCase();
  const productionHost = `${cleanSub}.${cleanDomain}`;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return {
    productionHost,
    productionUrl: `https://${productionHost}`,
    previewWebsiteUrl: origin ? `${origin}/?school=${encodeURIComponent(cleanSub)}` : `/?school=${encodeURIComponent(cleanSub)}`,
    previewLoginUrl: origin
      ? `${origin}/?school=${encodeURIComponent(cleanSub)}&portal=login`
      : `/?school=${encodeURIComponent(cleanSub)}&portal=login`,
  };
}

export function syncBrowserSchoolParam(subdomain: string): void {
  if (typeof window === 'undefined' || !subdomain) return;
  const url = new URL(window.location.href);
  url.searchParams.set('school', subdomain);
  window.history.replaceState({}, '', url.pathname + url.search);
}
