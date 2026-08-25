import type { TicketStatus } from '@/types';

const statusConfig: Record<TicketStatus, { bg: string; text: string }> = {
  '新建': { bg: 'bg-blue-100', text: 'text-blue-700' },
  '已分配': { bg: 'bg-purple-100', text: 'text-purple-700' },
  '审阅中': { bg: 'bg-amber-100', text: 'text-amber-700' },
  '已退回': { bg: 'bg-red-100', text: 'text-red-700' },
  '待确认': { bg: 'bg-teal-100', text: 'text-teal-700' },
  '已归档': { bg: 'bg-green-100', text: 'text-green-700' },
};

interface StatusBadgeProps {
  status: TicketStatus;
}

export default function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusConfig[status] || { bg: 'bg-gray-100', text: 'text-gray-700' };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text}`}
    >
      {status}
    </span>
  );
}
