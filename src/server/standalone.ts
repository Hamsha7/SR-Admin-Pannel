/**
 * Runs the /v1 API on its own (Node). The same `api` object can be wrapped for AWS Lambda:
 *   import { handle } from 'hono/aws-lambda'; export const handler = handle(api);
 */
import '../../scripts/_env';
import { serve } from '@hono/node-server';
import { api } from './api/app';

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: api.fetch, port });
console.log(`Saint Roman API listening on http://localhost:${port}/v1`);
