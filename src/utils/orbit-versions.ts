/**
 * Orbit package versions scaffolded into new projects.
 *
 * `orbit new` must not hardcode a stale range: the framework packages move
 * faster than the CLI. Resolve the newest published release from the npm
 * registry (dist-tag `latest`) and fall back to the pinned constants offline.
 */
export const ORBIT_PACKAGE_FALLBACK = Object.freeze({ core: '^0.4.0', common: '^0.3.0' });

/** Pinned ranges for the optional project templates (graphql / microservice). */
export const TEMPLATE_PACKAGE_FALLBACK = Object.freeze({
  graphql: '^0.1.18',
  graphqlPeer: '^16.9.0',
  microservices: '^0.1.12',
  microservicesTcp: '^0.1.11',
});

const PACKAGES = Object.freeze({ core: '@galaxy-stack/orbit-core', common: '@galaxy-stack/orbit-common' });
const TEMPLATE_PACKAGES = Object.freeze({
  graphql: Object.freeze({ graphql: '@galaxy-stack/orbit-graphql' }),
  microservice: Object.freeze({
    microservices: '@galaxy-stack/orbit-microservices',
    microservicesTcp: '@galaxy-stack/orbit-microservices-tcp',
  }),
});
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

export interface OrbitVersions {
  readonly core: string;
  readonly common: string;
}

export type ProjectTemplateName = 'api' | 'graphql' | 'microservice';

export interface TemplateVersions {
  readonly graphql?: string;
  readonly graphqlPeer?: string;
  readonly microservices?: string;
  readonly microservicesTcp?: string;
}

async function latestTag(name: string, fetchImpl: typeof fetch, timeoutMs: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { version?: unknown };
    return typeof body.version === 'string' && VERSION.test(body.version) ? body.version : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveOrbitVersions(
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<OrbitVersions> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 4000;
  const [core, common] = await Promise.all([
    latestTag(PACKAGES.core, fetchImpl, timeoutMs),
    latestTag(PACKAGES.common, fetchImpl, timeoutMs),
  ]);
  return {
    core: core === null ? ORBIT_PACKAGE_FALLBACK.core : `^${core}`,
    common: common === null ? ORBIT_PACKAGE_FALLBACK.common : `^${common}`,
  };
}

/**
 * Resolve the extra packages a project template needs. Always returns a
 * complete set (registry value when reachable, pinned fallback otherwise).
 */
export async function resolveTemplateVersions(
  template: ProjectTemplateName,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<TemplateVersions> {
  if (template === 'api') return {};
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 4000;
  const packages = TEMPLATE_PACKAGES[template];
  const entries = Object.entries(packages);
  const resolved = await Promise.all(
    entries.map(async ([key, name]) => [key, await latestTag(name, fetchImpl, timeoutMs)] as const),
  );
  if (template === 'graphql') {
    return {
      graphql: resolved[0][1] === null ? TEMPLATE_PACKAGE_FALLBACK.graphql : `^${resolved[0][1]}`,
      graphqlPeer: TEMPLATE_PACKAGE_FALLBACK.graphqlPeer,
    };
  }
  return {
    microservices: resolved[0][1] === null ? TEMPLATE_PACKAGE_FALLBACK.microservices : `^${resolved[0][1]}`,
    microservicesTcp: resolved[1][1] === null ? TEMPLATE_PACKAGE_FALLBACK.microservicesTcp : `^${resolved[1][1]}`,
  };
}
