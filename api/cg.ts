import type { IncomingMessage, ServerResponse } from 'node:http';

const ALLOWED_TARGETS: Record<string, string> = {
  simple: 'https://api.coingecko.com/api/v3/simple/token_price/solana',
  gt: 'https://api.geckoterminal.com/api/v2/networks/solana',
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const host = req.headers.host ?? 'localhost';
  const reqUrl = new URL(req.url ?? '/', `http://${host}`);
  const target = reqUrl.searchParams.get('target') ?? 'simple';
  const path = reqUrl.searchParams.get('path') ?? '';

  if (!(target in ALLOWED_TARGETS)) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Unsupported proxy target' }));
    return;
  }

  const base = ALLOWED_TARGETS[target];
  const upstream = new URL(path ? `${base}/${path.replace(/^\/+/, '')}` : base);

  for (const [key, value] of reqUrl.searchParams.entries()) {
    if (key !== 'target' && key !== 'path') {
      upstream.searchParams.set(key, value);
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  const apiKey = process.env.COINGECKO_API_KEY;
  if (apiKey && target === 'simple') {
    headers['x-cg-demo-api-key'] = apiKey;
  }

  try {
    const upstreamRes = await fetch(upstream.toString(), { headers });
    const body = await upstreamRes.text();
    res.statusCode = upstreamRes.status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
    res.end(body);
  } catch (err) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Upstream fetch failed',
      }),
    );
  }
}
