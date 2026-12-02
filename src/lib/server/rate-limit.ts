const windows = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(request: Request, action: string, maximum: number, windowMs = 60_000): Response | null {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const address = request.headers.get('x-real-ip') || forwarded || 'local';
  const now = Date.now();
  const key = `${action}:${address}`;
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    if (windows.size > 5000) {
      for (const [entry, value] of windows) if (value.resetAt <= now) windows.delete(entry);
    }
    return null;
  }
  if (current.count >= maximum) {
    return Response.json({ message: 'Too many requests. Please wait a moment before trying again.' }, {
      status: 429,
      headers: { 'Retry-After': String(Math.max(1, Math.ceil((current.resetAt - now) / 1000))) },
    });
  }
  current.count += 1;
  return null;
}
