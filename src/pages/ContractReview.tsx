import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { UserPlus, Send, RotateCcw, Archive, ChevronDown, ChevronUp, Loader2, AlertCircle, X, GitCompare, FileDown, CheckCircle2, Clock } from 'lucide-react';
import { useStore } from '@/store/useStore';
import StatusBadge from '@/components/StatusBadge';
import RiskBadge from '@/components/RiskBadge';
import type { RiskLevel, ClauseStatus, TicketEventType } from '@/types';

const riskLevels: RiskLevel[] = ['高', '中', '低', '无'];
const clauseStatuses: ClauseStatus[] = ['未审阅', '已确认', '已修改', '已关闭'];

const eventDotColorMap: Record<TicketEventType, string> = {
  '分配': 'bg-purple-500',
  '条款审阅修改': 'bg-blue-500',
  '提交': 'bg-[#1e3a5f]',
  '退回': 'bg-red-500',
  '归档': 'bg-green-600',
};

const riskColorMap: Record<RiskLevel, string> = {
  '高': 'bg-red-500',
  '中': 'bg-amber-500',
  '低': 'bg-green-500',
  '无': 'bg-gray-400',
  '未审阅': 'bg-gray-300',
};

export default function ContractReview() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    currentTicket, clauses, loading, error, ticketEvents,
    fetchTicketById, fetchClauses, updateClause, fetchTicketEvents,
    assignTicket, submitReview, returnTicket, archiveTicket, clearError,
  } = useStore();

  const [riskFilter, setRiskFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [partyFilter, setPartyFilter] = useState('');
  const [expandedClause, setExpandedClause] = useState<string | null>(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [assignOperator, setAssignOperator] = useState('');
  const [archiveOperator, setArchiveOperator] = useState('');

  useEffect(() => {
    if (id) {
      fetchTicketById(id);
      fetchClauses(id);
      fetchTicketEvents(id);
    }
  }, [id]);

  const filteredClauses = clauses.filter((c) => {
    if (riskFilter && c.riskLevel !== riskFilter) return false;
    if (statusFilter && c.clauseStatus !== statusFilter) return false;
    if (partyFilter && !c.responsibleParty.includes(partyFilter)) return false;
    return true;
  });

  const reviewedCount = clauses.filter((c) => c.clauseStatus !== '未审阅').length;
  const totalCount = clauses.length;

  const handleAssign = async () => {
    if (!id || !assignee.trim() || !assignOperator.trim()) return;
    await assignTicket(id, assignee.trim(), assignOperator.trim());
    setShowAssignModal(false);
    setAssignee('');
    setAssignOperator('');
  };

  const handleSubmitReview = async () => {
    if (!id) return;
    await submitReview(id);
  };

  const handleReturn = async () => {
    if (!id || !returnReason.trim()) return;
    await returnTicket(id, returnReason.trim());
    setShowReturnModal(false);
    setReturnReason('');
  };

  const handleArchive = async () => {
    if (!id || !archiveOperator.trim()) return;
    await archiveTicket(id, archiveOperator.trim());
    setShowArchiveModal(false);
    setArchiveOperator('');
  };

  const handleClauseUpdate = async (clauseId: string, field: string, value: string) => {
    if (!id) return;
    await updateClause(id, clauseId, { [field]: value });
  };

  const handleConfirmClause = async (clauseId: string) => {
    if (!id) return;
    await updateClause(id, clauseId, { clauseStatus: '已确认' });
  };

  if (loading && !currentTicket) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-[#1e3a5f] animate-spin" />
      </div>
    );
  }

  if (!currentTicket) {
    return <div className="text-center py-20 text-gray-400">工单不存在</div>;
  }

  return (
    <div className="animate-fade-in space-y-6">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-700 text-sm">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
          <button onClick={clearError} className="ml-auto"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-[#1e3a5f] mb-1">{currentTicket.contractName}</h1>
            <div className="flex items-center gap-3 text-sm text-gray-500">
              <span>{currentTicket.contractType}</span>
              <span>·</span>
              <span>¥{currentTicket.contractAmount.toLocaleString()}</span>
              <span>·</span>
              <StatusBadge status={currentTicket.status} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            {currentTicket.status === '新建' && (
              <button onClick={() => setShowAssignModal(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors">
                <UserPlus className="w-4 h-4" />分配法务
              </button>
            )}
            {(currentTicket.status === '已分配' || currentTicket.status === '已退回') && (
              <button onClick={handleSubmitReview} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-[#1e3a5f] text-white rounded-lg hover:bg-[#152d4a] transition-colors">
                <Send className="w-4 h-4" />提交审阅
              </button>
            )}
            {currentTicket.status === '审阅中' && (
              <button onClick={() => setShowReturnModal(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors">
                <RotateCcw className="w-4 h-4" />退回修改
              </button>
            )}
            {currentTicket.status === '待确认' && (
              <button onClick={() => setShowArchiveModal(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors">
                <Archive className="w-4 h-4" />归档
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div><span className="text-gray-400">甲方</span><p className="font-medium text-gray-700 mt-0.5">{currentTicket.partyA}</p></div>
          <div><span className="text-gray-400">乙方</span><p className="font-medium text-gray-700 mt-0.5">{currentTicket.partyB}</p></div>
          <div><span className="text-gray-400">版本</span><p className="font-medium text-gray-700 mt-0.5">v{currentTicket.currentVersion}</p></div>
          <div><span className="text-gray-400">法务人员</span><p className="font-medium text-gray-700 mt-0.5">{currentTicket.assignee || '未分配'}</p></div>
        </div>
        {currentTicket.returnReason && (
          <div className="mt-4 p-3 bg-red-50 border border-red-100 rounded-lg text-sm text-red-700">
            <span className="font-medium">退回原因：</span>{currentTicket.returnReason}
          </div>
        )}
        <div className="flex items-center gap-4 mt-4">
          <button onClick={() => navigate(`/compare/${id}`)} className="text-sm text-[#1e3a5f] hover:underline flex items-center gap-1">
            <GitCompare className="w-4 h-4" />版本对比
          </button>
          <button onClick={() => navigate(`/report/${id}`)} className="text-sm text-[#1e3a5f] hover:underline flex items-center gap-1">
            <FileDown className="w-4 h-4" />审阅报告
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none">
              <option value="">全部风险</option>
              {riskLevels.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none">
              <option value="">全部状态</option>
              {clauseStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input placeholder="负责方筛选..." value={partyFilter} onChange={(e) => setPartyFilter(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none w-40" />
          </div>
          <div className="text-sm text-gray-500">
            审阅进度：<span className="font-medium text-[#1e3a5f]">{reviewedCount}/{totalCount}</span>
            <div className="w-32 h-2 bg-gray-100 rounded-full mt-1">
              <div className="h-full bg-[#1e3a5f] rounded-full transition-all" style={{ width: totalCount > 0 ? `${(reviewedCount / totalCount) * 100}%` : '0%' }} />
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {filteredClauses.map((clause) => {
            const isExpanded = expandedClause === clause.id;
            return (
              <div key={clause.id} className={`rounded-lg border overflow-hidden transition-all ${isExpanded ? 'shadow-md' : 'shadow-sm'}`}>
                <div className="flex">
                  <div className={`w-1.5 flex-shrink-0 ${riskColorMap[clause.riskLevel]}`} />
                  <div className="flex-1 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs text-gray-400">第{clause.clauseIndex}条</span>
                          <h3 className="font-medium text-gray-800">{clause.clauseTitle}</h3>
                          {clause.isRequired && (
                            <span className="px-1.5 py-0.5 bg-red-50 text-red-600 text-xs rounded font-medium">必需</span>
                          )}
                          <RiskBadge level={clause.riskLevel} />
                        </div>
                        <p className="text-sm text-gray-600 line-clamp-2">{clause.clauseContent}</p>
                      </div>
                      <button onClick={() => setExpandedClause(isExpanded ? null : clause.id)} className="p-1 rounded hover:bg-gray-100 flex-shrink-0">
                        {isExpanded ? <ChevronUp className="w-5 h-5 text-gray-400" /> : <ChevronDown className="w-5 h-5 text-gray-400" />}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="mt-4 pt-4 border-t border-gray-100 space-y-3 animate-slide-up">
                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs text-gray-500 mb-1">风险等级</label>
                            <select value={clause.riskLevel} onChange={(e) => handleClauseUpdate(clause.id, 'riskLevel', e.target.value)} className="w-full px-2 py-1.5 border border-gray-200 rounded text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none">
                              {riskLevels.map((r) => <option key={r} value={r}>{r}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-gray-500 mb-1">条款状态</label>
                            <select value={clause.clauseStatus} onChange={(e) => handleClauseUpdate(clause.id, 'clauseStatus', e.target.value)} className="w-full px-2 py-1.5 border border-gray-200 rounded text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none">
                              {clauseStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-gray-500 mb-1">负责方</label>
                            <input value={clause.responsibleParty} onChange={(e) => handleClauseUpdate(clause.id, 'responsibleParty', e.target.value)} className="w-full px-2 py-1.5 border border-gray-200 rounded text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none" />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">审阅意见</label>
                          <textarea rows={3} value={clause.reviewOpinion} onChange={(e) => handleClauseUpdate(clause.id, 'reviewOpinion', e.target.value)} className="w-full px-2 py-1.5 border border-gray-200 rounded text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none resize-y" />
                        </div>
                        <div className="flex justify-end">
                          <button onClick={() => handleConfirmClause(clause.id)} className="flex items-center gap-1 px-3 py-1.5 text-sm bg-[#1e3a5f] text-white rounded hover:bg-[#152d4a] transition-colors">
                            <CheckCircle2 className="w-4 h-4" />确认条款
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {filteredClauses.length === 0 && (
            <div className="text-center py-10 text-gray-400 text-sm">暂无匹配条款</div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
        <div className="flex items-center gap-2 mb-4">
          <Clock className="w-5 h-5 text-[#1e3a5f]" />
          <h2 className="text-lg font-bold text-[#1e3a5f]">工单操作时间线</h2>
        </div>
        {ticketEvents.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-sm">暂无操作记录</div>
        ) : (
          <ol className="relative border-l border-gray-200 ml-2 space-y-6">
            {ticketEvents.map((event) => (
              <li key={event.id} className="ml-6">
                <span className={`absolute -left-[7px] flex items-center justify-center w-3.5 h-3.5 rounded-full ring-4 ring-white ${eventDotColorMap[event.eventType]}`} />
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-medium text-gray-800">{event.eventType}</span>
                  {event.fromStatus && event.toStatus && (
                    <span className="text-xs text-gray-500">
                      {event.fromStatus} → {event.toStatus}
                    </span>
                  )}
                  {event.eventType === '提交' && event.version != null && (
                    <span className="px-1.5 py-0.5 bg-[#1e3a5f]/10 text-[#1e3a5f] text-xs rounded font-medium">
                      版本 v{event.version}
                    </span>
                  )}
                </div>
                <div className="text-xs text-gray-400 mb-1">
                  {event.operator} · {new Date(event.occurredAt).toLocaleString()}
                </div>
                {event.eventType === '退回' && (
                  <div className="mt-1 p-2 bg-red-50 border border-red-100 rounded text-sm text-red-700">
                    <span className="font-medium">退回原因：</span>
                    {event.detail.replace(/^退回原因：/, '')}
                  </div>
                )}
                {event.eventType !== '退回' && event.detail && (
                  <p className="text-sm text-gray-600">{event.detail}</p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      {showAssignModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 animate-fade-in" onClick={() => setShowAssignModal(false)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4 animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="text-lg font-bold text-[#1e3a5f]">分配法务人员</h2>
              <button onClick={() => setShowAssignModal(false)} className="p-1 rounded hover:bg-gray-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">法务人员姓名</label>
                <input value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none" placeholder="请输入法务人员姓名" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">当前操作人 <span className="text-red-500">*</span></label>
                <input value={assignOperator} onChange={(e) => setAssignOperator(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none" placeholder="请输入操作人姓名" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setShowAssignModal(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">取消</button>
              <button onClick={handleAssign} disabled={!assignee.trim() || !assignOperator.trim()} className="px-4 py-2 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed">确认分配</button>
            </div>
          </div>
        </div>
      )}

      {showReturnModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 animate-fade-in" onClick={() => setShowReturnModal(false)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4 animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="text-lg font-bold text-[#1e3a5f]">退回修改</h2>
              <button onClick={() => setShowReturnModal(false)} className="p-1 rounded hover:bg-gray-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">退回原因</label>
              <textarea rows={4} value={returnReason} onChange={(e) => setReturnReason(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none resize-y" placeholder="请输入退回原因..." />
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setShowReturnModal(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">取消</button>
              <button onClick={handleReturn} className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700">确认退回</button>
            </div>
          </div>
        </div>
      )}

      {showArchiveModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 animate-fade-in" onClick={() => setShowArchiveModal(false)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4 animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="text-lg font-bold text-[#1e3a5f]">归档工单</h2>
              <button onClick={() => setShowArchiveModal(false)} className="p-1 rounded hover:bg-gray-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">当前操作人 <span className="text-red-500">*</span></label>
              <input value={archiveOperator} onChange={(e) => setArchiveOperator(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none" placeholder="请输入操作人姓名" />
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setShowArchiveModal(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">取消</button>
              <button onClick={handleArchive} disabled={!archiveOperator.trim()} className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed">确认归档</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
