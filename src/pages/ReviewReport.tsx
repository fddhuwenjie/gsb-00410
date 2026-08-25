import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { FileDown, Loader2, Scale } from 'lucide-react';
import { useStore } from '@/store/useStore';
import RiskBadge from '@/components/RiskBadge';
import StatusBadge from '@/components/StatusBadge';

export default function ReviewReport() {
  const { id } = useParams<{ id: string }>();
  const { reportData, loading, fetchReportData } = useStore();

  useEffect(() => {
    if (id) fetchReportData(id);
  }, [id]);

  const handleExport = (format: 'pdf' | 'json') => {
    if (!id) return;
    window.open(`/api/tickets/${id}/report/export?format=${format}`, '_blank');
  };

  if (loading || !reportData) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-[#1e3a5f] animate-spin" />
      </div>
    );
  }

  const { ticket, clauses, returnRecords, riskSummary } = reportData;

  const formatDateTime = (d: string) => new Date(d).toLocaleString('zh-CN');

  const statusTimeline: Array<{ status: string; time: string | null; note?: string }> = [
    { status: '新建', time: ticket.createdAt },
    { status: '已分配', time: ticket.assignee ? ticket.updatedAt : null },
    { status: '审阅中', time: null },
    { status: '已退回', time: ticket.returnedAt, note: ticket.returnReason || undefined },
    { status: '待确认', time: null },
    { status: '已归档', time: ticket.archivedAt },
  ];

  return (
    <div className="animate-fade-in relative">
      <div className="paper-container max-w-4xl mx-auto bg-white rounded-lg shadow-lg border border-gray-100">
        <div className="p-10">
          <div className="text-center mb-10 pb-6 border-b-2 border-[#1e3a5f]">
            <div className="flex items-center justify-center gap-3 mb-3">
              <Scale className="w-8 h-8 text-[#1e3a5f]" />
              <h1 className="text-2xl font-serif font-bold text-[#1e3a5f]">合同审阅报告</h1>
            </div>
            <p className="text-lg text-gray-700 mb-2">{ticket.contractName}</p>
            <p className="text-sm text-gray-400">生成时间：{formatDateTime(new Date().toISOString())}</p>
          </div>

          <section className="mb-8">
            <h2 className="text-lg font-serif font-bold text-[#1e3a5f] mb-4 pb-2 border-b border-gray-200">一、合同基本信息</h2>
            <div className="grid grid-cols-2 gap-y-3 gap-x-8 text-sm">
              <div><span className="text-gray-400">合同名称：</span><span className="text-gray-800 font-medium">{ticket.contractName}</span></div>
              <div><span className="text-gray-400">合同类型：</span><span className="text-gray-800 font-medium">{ticket.contractType}</span></div>
              <div><span className="text-gray-400">合同金额：</span><span className="text-gray-800 font-medium">¥{ticket.contractAmount.toLocaleString()}</span></div>
              <div><span className="text-gray-400">当前版本：</span><span className="text-gray-800 font-medium">v{ticket.currentVersion}</span></div>
              <div><span className="text-gray-400">甲方：</span><span className="text-gray-800 font-medium">{ticket.partyA}</span></div>
              <div><span className="text-gray-400">乙方：</span><span className="text-gray-800 font-medium">{ticket.partyB}</span></div>
              <div><span className="text-gray-400">工单状态：</span><StatusBadge status={ticket.status} /></div>
              <div><span className="text-gray-400">法务人员：</span><span className="text-gray-800 font-medium">{ticket.assignee || '未分配'}</span></div>
              <div><span className="text-gray-400">创建时间：</span><span className="text-gray-800">{formatDateTime(ticket.createdAt)}</span></div>
              <div><span className="text-gray-400">更新时间：</span><span className="text-gray-800">{formatDateTime(ticket.updatedAt)}</span></div>
            </div>
          </section>

          <section className="mb-8">
            <h2 className="text-lg font-serif font-bold text-[#1e3a5f] mb-4 pb-2 border-b border-gray-200">二、风险摘要</h2>
            <div className="grid grid-cols-5 gap-4">
              <div className="text-center p-4 bg-red-50 rounded-lg">
                <p className="text-2xl font-bold text-red-600">{riskSummary.high}</p>
                <p className="text-sm text-red-600 mt-1">高风险</p>
              </div>
              <div className="text-center p-4 bg-amber-50 rounded-lg">
                <p className="text-2xl font-bold text-amber-600">{riskSummary.medium}</p>
                <p className="text-sm text-amber-600 mt-1">中风险</p>
              </div>
              <div className="text-center p-4 bg-green-50 rounded-lg">
                <p className="text-2xl font-bold text-green-600">{riskSummary.low}</p>
                <p className="text-sm text-green-600 mt-1">低风险</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-lg">
                <p className="text-2xl font-bold text-gray-600">{riskSummary.none}</p>
                <p className="text-sm text-gray-600 mt-1">无风险</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                <p className="text-2xl font-bold text-gray-400">{riskSummary.unreviewed}</p>
                <p className="text-sm text-gray-400 mt-1">未审阅</p>
              </div>
            </div>
          </section>

          <section className="mb-8">
            <h2 className="text-lg font-serif font-bold text-[#1e3a5f] mb-4 pb-2 border-b border-gray-200">三、条款审阅明细</h2>
            {clauses.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-gray-500 text-left">
                      <th className="px-3 py-2 font-medium">序号</th>
                      <th className="px-3 py-2 font-medium">条款标题</th>
                      <th className="px-3 py-2 font-medium">必需</th>
                      <th className="px-3 py-2 font-medium">风险等级</th>
                      <th className="px-3 py-2 font-medium">审阅意见</th>
                      <th className="px-3 py-2 font-medium">负责方</th>
                      <th className="px-3 py-2 font-medium">状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {clauses.map((c) => (
                      <tr key={c.id} className="hover:bg-gray-50/50">
                        <td className="px-3 py-2 text-gray-500">{c.clauseIndex}</td>
                        <td className="px-3 py-2 font-medium text-gray-800 max-w-[200px] truncate">{c.clauseTitle}</td>
                        <td className="px-3 py-2">{c.isRequired ? <span className="text-red-500 text-xs">是</span> : <span className="text-gray-400 text-xs">否</span>}</td>
                        <td className="px-3 py-2"><RiskBadge level={c.riskLevel} /></td>
                        <td className="px-3 py-2 text-gray-600 max-w-[200px] truncate">{c.reviewOpinion || '—'}</td>
                        <td className="px-3 py-2 text-gray-600">{c.responsibleParty || '—'}</td>
                        <td className="px-3 py-2 text-gray-600">{c.clauseStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-400">暂无条款数据</div>
            )}
          </section>

          <section className="mb-8">
            <h2 className="text-lg font-serif font-bold text-[#1e3a5f] mb-4 pb-2 border-b border-gray-200">四、退回记录</h2>
            {returnRecords.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-gray-500 text-left">
                      <th className="px-3 py-2 font-medium">退回时间</th>
                      <th className="px-3 py-2 font-medium">从版本</th>
                      <th className="px-3 py-2 font-medium">退回人</th>
                      <th className="px-3 py-2 font-medium">原因</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {returnRecords.map((r) => (
                      <tr key={r.id} className="hover:bg-gray-50/50">
                        <td className="px-3 py-2 text-gray-600">{formatDateTime(r.returnedAt)}</td>
                        <td className="px-3 py-2 text-gray-600">v{r.fromVersion}</td>
                        <td className="px-3 py-2 text-gray-600">{r.returnedBy}</td>
                        <td className="px-3 py-2 text-gray-600">{r.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-400">无退回记录</div>
            )}
          </section>

          <section>
            <h2 className="text-lg font-serif font-bold text-[#1e3a5f] mb-4 pb-2 border-b border-gray-200">五、处理记录</h2>
            <div className="relative">
              <div className="absolute left-3 top-0 bottom-0 w-px bg-gray-200" />
              <div className="space-y-4">
                {statusTimeline
                  .filter((item) => item.time)
                  .map((item, idx) => (
                    <div key={idx} className="flex items-start gap-4 pl-7 relative">
                      <div className="absolute left-1 top-1.5 w-5 h-5 rounded-full bg-[#1e3a5f] flex items-center justify-center">
                        <div className="w-2 h-2 bg-white rounded-full" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-800">{item.status}</span>
                          <span className="text-xs text-gray-400">{item.time ? formatDateTime(item.time) : ''}</span>
                        </div>
                        {item.note && <p className="text-sm text-gray-500 mt-0.5">{item.note}</p>}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className="fixed bottom-8 right-8 flex flex-col gap-2 z-50">
        <button onClick={() => handleExport('pdf')} className="flex items-center gap-2 px-4 py-3 bg-red-600 text-white rounded-lg shadow-lg hover:bg-red-700 transition-colors text-sm">
          <FileDown className="w-4 h-4" />导出PDF
        </button>
        <button onClick={() => handleExport('json')} className="flex items-center gap-2 px-4 py-3 bg-[#1e3a5f] text-white rounded-lg shadow-lg hover:bg-[#152d4a] transition-colors text-sm">
          <FileDown className="w-4 h-4" />导出JSON
        </button>
      </div>
    </div>
  );
}
