export function requestUrl(request: { url: string; headers: Headers }, destination: string): URL {
  const url = new URL(destination, request.url);
  // NextURL normalizes loopback addresses to localhost. Cookies belong to the original host.
  const host = request.headers.get('host');
  if (host) url.host = host;
  return url;
}
