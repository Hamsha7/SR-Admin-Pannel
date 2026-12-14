import { api } from '@/server/api/app';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300; // SSE /v1/live keeps a connection open up to 5 minutes

const handler = (req: Request) => api.fetch(req);
export { handler as GET, handler as POST, handler as OPTIONS };
