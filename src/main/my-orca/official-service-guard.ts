import type { MainHttpClient } from '../network/http-client'

// Version tags hold builds; the fixed policy tags (agent state rules, WSL hosts) are plain data.
const OFFICIAL_BUILDS =
  /^\/(?:repos\/)?stablyai\/orca(?:-hourly|-adhoc)?\/releases(?:$|\.atom|\/(?!download\/(?!v\d)))/i
const OFFICIAL_BUN_POLICY = /^\/stablyai\/orca\/[^/]+\/config\/bun-aot-policy\//i
const OFFICIAL_REPORTS = /^\/(?:v1\/feedback|whats-new)(?:\/|$)/i

/** Official builds, update notices and report intake: My Orca never reads or posts to them. */
export function isBlockedOfficialRequest(rawUrl: string): boolean {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return false
  }
  switch (url.hostname.toLowerCase()) {
    case 'github.com':
    case 'api.github.com':
      return OFFICIAL_BUILDS.test(url.pathname)
    case 'raw.githubusercontent.com':
      return OFFICIAL_BUN_POLICY.test(url.pathname)
    case 'orca.dev':
    case 'www.orca.dev':
      return OFFICIAL_REPORTS.test(url.pathname)
    default:
      return false
  }
}

export function withOfficialServiceGuard(client: MainHttpClient): MainHttpClient {
  const refuse = (url: string): Promise<Response> | null =>
    isBlockedOfficialRequest(url)
      ? Promise.reject(
          new Error('My Orca does not use the official Orca update and report services')
        )
      : null
  const { fetchThroughProxy } = client
  return {
    ...client,
    fetch: (url, init) => refuse(url) ?? client.fetch(url, init),
    ...(fetchThroughProxy
      ? {
          fetchThroughProxy: (proxy, url, init) =>
            refuse(url) ?? fetchThroughProxy(proxy, url, init)
        }
      : {})
  }
}
