import type { Metadata } from 'next';
import { RrspTfsaPlanner } from '@/components/RrspTfsaPlanner';
import { SITE_NAME } from '@/lib/site';

export const metadata: Metadata = {
  title: `RRSP or TFSA? Planner for 2025 and 2026 | ${SITE_NAME}`,
  description:
    'Plan how to split what you save every year between an RRSP and a TFSA, from your income today through retirement, with CPP, OAS and the estimator’s tax math.',
};

export default function RrspVsTfsaPage() {
  return <RrspTfsaPlanner />;
}
