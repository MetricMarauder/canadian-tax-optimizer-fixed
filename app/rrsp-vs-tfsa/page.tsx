import type { Metadata } from 'next';
import { RrspTfsaPlanner } from '@/components/RrspTfsaPlanner';
import { SITE_NAME } from '@/lib/site';

export const metadata: Metadata = {
  title: `RRSP or TFSA? Planner for 2025 and 2026 | ${SITE_NAME}`,
  description:
    'Find out whether each dollar you save does more in an RRSP or a TFSA, for your income and province, using the estimator’s tax and benefit math.',
};

export default function RrspVsTfsaPage() {
  return <RrspTfsaPlanner />;
}
