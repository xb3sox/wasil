/**
 * Mirrors how Next.js app route handlers hand the request to user code
 * (`proxyNextRequest` in next/dist/server/route-modules/app-route/module.js):
 * a Proxy whose getters read from the real request. `instanceof Request` is
 * still true, but undici's internal-slot brand check is not, so
 * `new Request(proxy, init)` throws "Failed to parse URL from [object Request]".
 */
export const nextRouteHandlerRequest = (request: Request): Request =>
  new Proxy(request, {
    get: (target, prop) => Reflect.get(target, prop, target) as unknown,
  });
