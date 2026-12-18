import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildOpenApiDocument } from './openApiSpec.ts';

function collectApiRoutes(dir: string, rootDir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectApiRoutes(full, rootDir));
    } else if (entry.name === 'route.ts') {
      const rel = path.relative(rootDir, dir).replace(/\\/g, '/');
      if (rel.includes('[...notFound]')) continue;
      results.push(`/api${rel ? `/${rel}` : ''}`);
    }
  }
  return results.sort();
}

describe('openApiSpec completeness', () => {
  it('documents every non-catchall route file under src/app/api in OpenAPI 3.1 paths', () => {
    const apiRoot = path.resolve(process.cwd(), 'src/app/api');
    const discoveredRoutes = collectApiRoutes(apiRoot, apiRoot);
    const spec = buildOpenApiDocument('http://localhost:3000');
    const documentedPaths = Object.keys(spec.paths).sort();

    for (const routePath of discoveredRoutes) {
      assert.ok(
        documentedPaths.includes(routePath),
        `Route ${routePath} is missing from OpenAPI 3.1 specification!`
      );

      // Verify HTTP methods exported in route.ts match documented path operations
      const routeFile = path.join(
        apiRoot,
        routePath.replace(/^\/api\/?/, ''),
        'route.ts'
      );
      const source = fs.readFileSync(routeFile, 'utf8');
      const specOps = spec.paths[routePath as keyof typeof spec.paths] as Record<string, unknown>;
      for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
        const regex = new RegExp(`export\\s+async\\s+function\\s+${method.toUpperCase()}\\b`);
        if (regex.test(source)) {
          assert.ok(
            specOps && typeof specOps[method] === 'object',
            `Method ${method.toUpperCase()} exported in ${routePath} is missing from openApiSpec`
          );
        }
      }
    }
  });
});
