import { useEffect } from 'react';
import { FileText, Eye, AlertTriangle, Archive, Loader2, Activity } from 'lucide-react';
import { useStore } from '@/store/useStore';
import type { RiskLevel, TicketStatus } from '@/types';

const riskColors: Record<RiskLevel, string> = {
  '高': 'bg-red-500',
  '中': 'bg-amber-500',
  '低': 'bg-green-500',
  '无': 'bg-gray-400',
  '未审阅': 'bg-gray-300',
};

const statusColors: Record<TicketStatus, string> = {
  '新建': 'bg-blue-500',
  '已分配': 'bg-purple-500',
  '审阅中': 'bg-amber-500',
  '已退回': 'bg-red-500',
  '待确认': 'bg-teal-500',
  '已归档': 'bg-green-500',
};

export default function RiskDashboard() {
  const { dashboardStats, loading, fetchDashboardStats } = useStore();

  useEffect(() => {
    fetchDashboardStats();
  }, []);

  if (loading || !dashboardStats) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-[#1e3a5f] animate-spin" />
      </div>
    );
  }

  const stats = dashboardStats;

  const statCards = [
    { label: '总工单数', value: stats.totalTickets, icon: FileText, color: 'bg-[#1e3a5f]' },
    { label: '审阅中', value: stats.statusDistribution['审阅中'] || 0, icon: Eye, color: 'bg-amber-500' },
    { label: '高风险未关闭', value: stats.highRiskUnclosed, icon: AlertTriangle, color: 'bg-red-500' },
    { label: '已归档', value: stats.statusDistribution['已归档'] || 0, icon: Archive, color: 'bg-green-500' },
  ];

  const riskEntries = (Object.entries(stats.riskDistribution) as [RiskLevel, number][]).filter(([, v]) => v > 0);
  const maxRisk = Math.max(...riskEntries.map(([, v]) => v), 1);

  const statusEntries = (Object.entries(stats.statusDistribution) as [TicketStatus, number][]).filter(([, v]) => v > 0);
  const maxStatus = Math.max(...statusEntries.map(([, v]) => v), 1);

  return (
    <div className="animate-fade-in space-y-6">
      <div className="grid grid-cols-4 gap-4">
        {statCards.map((card) => (
          <div key={card.label} className="bg-white rounded-lg shadow-sm border border-gray-100 p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-gray-500">{card.label}</span>
              <div className={`w-9 h-9 ${card.color} rounded-lg flex items-center justify-center`}>
                <card.icon className="w-5 h-5 text-white" />
              </div>
            </div>
            <p className="text-3xl font-bold text-[#1e3a5f]">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-6">
        <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
          <h2 className="text-base font-bold text-[#1e3a5f] mb-4">风险分布</h2>
          <div className="space-y-3">
            {riskEntries.map(([level, count]) => (
              <div key={level} className="flex items-center gap-3">
                <span className="w-12 text-sm text-gray-600 text-right">{level}</span>
                <div className="flex-1 h-7 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${riskColors[level]} rounded-full transition-all duration-500 flex items-center justify-end pr-2`}
                    style={{ width: `${(count / maxRisk) * 100}%` }}
                  >
                    <span className="text-xs text-white font-medium">{count}</span>
                  </div>
                </div>
              </div>
            ))}
            {riskEntries.length === 0 && <div className="text-center py-6 text-gray-400 text-sm">暂无数据</div>}
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
          <h2 className="text-base font-bold text-[#1e3a5f] mb-4">状态分布</h2>
          <div className="space-y-3">
            {statusEntries.map(([status, count]) => (
              <div key={status} className="flex items-center gap-3">
                <span className="w-16 text-sm text-gray-600 text-right">{status}</span>
                <div className="flex-1 h-7 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${statusColors[status]} rounded-full transition-all duration-500 flex items-center justify-end pr-2`}
                    style={{ width: `${(count / maxStatus) * 100}%` }}
                  >
                    <span className="text-xs text-white font-medium">{count}</span>
                  </div>
                </div>
              </div>
            ))}
            {statusEntries.length === 0 && <div className="text-center py-6 text-gray-400 text-sm">暂无数据</div>}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
        <h2 className="text-base font-bold text-[#1e3a5f] mb-4">最近活动</h2>
        {stats.recentActivity.length > 0 ? (
          <div className="relative">
            <div className="absolute left-4 top-0 bottom-0 w-px bg-gray-200" />
            <div className="space-y-4">
              {stats.recentActivity.map((item) => (
                <div key={item.id} className="flex items-start gap-4 pl-8 relative">
                  <div className="absolute left-2 top-1.5 w-5 h-5 rounded-full bg-[#1e3a5f] flex items-center justify-center">
                    <Activity className="w-3 h-3 text-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-800 truncate">{item.contractName}</span>
                      <span className="text-xs text-gray-400 flex-shrink-0">{new Date(item.timestamp).toLocaleString('zh-CN')}</span>
                    </div>
                    <p className="text-sm text-gray-500">{item.action}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="text-center py-6 text-gray-400 text-sm">暂无活动记录</div>
        )}
      </div>

      {stats.highRiskUnclosed > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
          <h2 className="text-base font-bold text-[#1e3a5f] mb-4 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-500" />
            高风险未关闭条款
          </h2>
          <p className="text-sm text-gray-500 mb-3">当前共有 {stats.highRiskUnclosed} 条高风险未关闭条款需要关注</p>
          <div className="text-sm text-gray-400">请前往工单管理页面查看相关工单</div>
        </div>
      )}
    </div>
  );
}
