import Link from 'next/link';
import type { ComponentProps } from 'react';
import { adsEnabled } from '@/lib/advertising';

type Props = ComponentProps<typeof Link> & { href: string };

/** Once advertising is active, use full document navigations so that a guide's
 * third-party scripts cannot remain loaded when visiting the calculator. */
export default function SiteLink(props: Props) {
  if (!adsEnabled()) return <Link {...props} />;
  const { href, children, className, 'aria-current': current } = props;
  return <a href={href} className={className} aria-current={current}>{children}</a>;
}
