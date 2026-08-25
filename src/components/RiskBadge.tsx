import type { RiskLevel } from '@/types';

const riskConfig: Record<RiskLevel, { bg: string; text: string; border?: string }> = {
  '高': { bg: 'bg-red-100', text: 'text-red-700' },
  '中': { bg: 'bg-amber-100', text: 'text-amber-700' },
  '低': { bg: 'bg-green-100', text: 'text-green-700' },
  '无': { bg: 'bg-gray-100', text: 'text-gray-600' },
  '未审阅': { bg: 'bg-gray-50', text: 'text-gray-400', border: 'border border-dashed border-gray-300' },
};

interface RiskBadgeProps {
  level: RiskLevel;
}

export default function RiskBadge({ level }: RiskBadgeProps) {
  const config = riskConfig[level] || { bg: 'bg-gray-100', text: 'text-gray-600' };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text} ${config.border || ''}`}
    >
      {level}
    </span>
  );
}
