import { ADVERTISING, adsTxt } from '@/lib/advertising';

export const dynamic = 'force-static';

export function GET() {
  return new Response(adsTxt(ADVERTISING.publisherId), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
