// Resolve runtime assets from the application root instead of the web origin.
// This keeps the same source tree usable at / in development and at a
// repository sub-path such as /AETHER/ on GitHub Pages.
export const APP_ROOT_URL = new URL('../../', import.meta.url);

export function appUrl(path = '') {
  const relativePath = String(path ?? '').replace(/^\/+/, '');
  return new URL(relativePath, APP_ROOT_URL).toString();
}

export function appPath(path = '') {
  return new URL(String(path ?? '').replace(/^\/+/, ''), APP_ROOT_URL).pathname;
}
