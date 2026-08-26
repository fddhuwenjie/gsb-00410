import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Eye, Archive, UserPlus, X, AlertCircle, Loader2 } from 'lucide-react';
import { useStore } from '@/store/useStore';
import StatusBadge from '@/components/StatusBadge';
import type { ContractType, TicketStatus } from '@/types';

const contractTypes: ContractType[] = ['采购合同', '销售合同', '服务合同', '租赁合同', '劳动合同', '其他'];
const statusOptions: TicketStatus[] = ['新建', '已分配', '审阅中', '已退回', '待确认', '已归档'];

export default function TicketList() {
  const navigate = useNavigate();
  const { tickets, loading, error, fetchTickets, createTicket, archiveTicket, assignTicket, clearError } = useStore();

  const [statusFilter, setStatusFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    contractName: '',
    contractAmount: '',
    partyA: '',
    partyB: '',
    contractType: '采购合同' as ContractType,
    clauses: '',
  });

  useEffect(() => {
    fetchTickets();
  }, []);

  const handleFilter = () => {
    fetchTickets({
      status: statusFilter as TicketStatus || undefined,
      contractType: typeFilter as ContractType || undefined,
      search: search || undefined,
    });
  };

  useEffect(() => {
    handleFilter();
  }, [statusFilter, typeFilter, search]);

  const handleCreate = async () => {
    setFormError('');
    if (!form.contractName.trim()) {
      setFormError('合同名称不能为空');
      return;
    }
    if (!form.contractAmount || Number(form.contractAmount) <= 0) {
      setFormError('合同金额缺失或无效');
      return;
    }
    if (!form.partyA.trim() || !form.partyB.trim()) {
      setFormError('甲方和乙方不能为空');
      return;
    }
    if (!form.clauses.trim()) {
      setFormError('请至少输入一条条款');
      return;
    }
    const ticket = await createTicket({
      contractName: form.contractName,
      contractAmount: Number(form.contractAmount),
      partyA: form.partyA,
      partyB: form.partyB,
      contractType: form.contractType,
      clauses: form.clauses,
    });
    if (ticket) {
      setShowModal(false);
      setForm({ contractName: '', contractAmount: '', partyA: '', partyB: '', contractType: '采购合同', clauses: '' });
    }
  };

  const handleArchive = async (id: string) => {
    const operator = prompt('请输入当前操作人姓名');
    if (operator?.trim()) {
      await archiveTicket(id, operator.trim());
    }
  };

  const handleAssign = async (id: string) => {
    const assignee = prompt('请输入法务人员姓名');
    if (!assignee?.trim()) return;
    const operator = prompt('请输入当前操作人姓名');
    if (operator?.trim()) {
      await assignTicket(id, assignee.trim(), operator.trim());
    }
  };

  const formatDate = (d: string) => new Date(d).toLocaleDateString('zh-CN');

  return (
    <div className="animate-fade-in">
      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-700 text-sm">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
          <button onClick={clearError} className="ml-auto"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4 mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none"
          >
            <option value="">全部状态</option>
            {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none"
          >
            <option value="">全部类型</option>
            {contractTypes.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input
            type="text"
            placeholder="搜索合同名称..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none w-60"
          />
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#1e3a5f] animate-spin" />
          </div>
        ) : tickets.length === 0 ? (
          <div className="text-center py-20 text-gray-400">暂无工单数据</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-left">
                <th className="px-4 py-3 font-medium">合同名称</th>
                <th className="px-4 py-3 font-medium">合同类型</th>
                <th className="px-4 py-3 font-medium">金额</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 font-medium">法务人员</th>
                <th className="px-4 py-3 font-medium">版本</th>
                <th className="px-4 py-3 font-medium">更新时间</th>
                <th className="px-4 py-3 font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {tickets.map((t) => (
                <tr key={t.id} className="hover:bg-gray-50/50 transition-colors cursor-pointer" onClick={() => navigate(`/review/${t.id}`)}>
                  <td className="px-4 py-3 font-medium text-[#1e3a5f]">{t.contractName}</td>
                  <td className="px-4 py-3 text-gray-600">{t.contractType}</td>
                  <td className="px-4 py-3 text-gray-600">¥{t.contractAmount.toLocaleString()}</td>
                  <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                  <td className="px-4 py-3 text-gray-600">{t.assignee || '—'}</td>
                  <td className="px-4 py-3 text-gray-600">v{t.currentVersion}</td>
                  <td className="px-4 py-3 text-gray-500">{formatDate(t.updatedAt)}</td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-2">
                      <button onClick={() => navigate(`/review/${t.id}`)} className="p-1.5 rounded hover:bg-blue-50 text-blue-600 transition-colors" title="查看">
                        <Eye className="w-4 h-4" />
                      </button>
                      {t.status === '待确认' && (
                        <button onClick={() => handleArchive(t.id)} className="p-1.5 rounded hover:bg-green-50 text-green-600 transition-colors" title="归档">
                          <Archive className="w-4 h-4" />
                        </button>
                      )}
                      {t.status === '新建' && (
                        <button onClick={() => handleAssign(t.id)} className="p-1.5 rounded hover:bg-amber-50 text-amber-600 transition-colors" title="分配">
                          <UserPlus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <button
        onClick={() => setShowModal(true)}
        className="fixed bottom-8 right-8 bg-[#e67e22] hover:bg-[#d35400] text-white rounded-full w-14 h-14 flex items-center justify-center shadow-lg hover:shadow-xl transition-all z-50"
      >
        <Plus className="w-6 h-6" />
      </button>

      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 animate-fade-in" onClick={() => setShowModal(false)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="text-lg font-bold text-[#1e3a5f]">新建工单</h2>
              <button onClick={() => setShowModal(false)} className="p-1 rounded hover:bg-gray-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-4 space-y-4 max-h-[70vh] overflow-y-auto">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-700 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">合同名称</label>
                <input value={form.contractName} onChange={(e) => setForm({ ...form, contractName: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">合同金额</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">¥</span>
                  <input type="number" value={form.contractAmount} onChange={(e) => setForm({ ...form, contractAmount: e.target.value })} className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">甲方</label>
                  <input value={form.partyA} onChange={(e) => setForm({ ...form, partyA: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">乙方</label>
                  <input value={form.partyB} onChange={(e) => setForm({ ...form, partyB: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">合同类型</label>
                <select value={form.contractType} onChange={(e) => setForm({ ...form, contractType: e.target.value as ContractType })} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none">
                  {contractTypes.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">条款内容<span className="text-gray-400 font-normal ml-1">（每行一条）</span></label>
                <textarea rows={6} value={form.clauses} onChange={(e) => setForm({ ...form, clauses: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] outline-none resize-y" placeholder="第一条：&#10;第二条：&#10;第三条：..." />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">取消</button>
              <button onClick={handleCreate} disabled={loading} className="px-4 py-2 text-sm bg-[#1e3a5f] text-white rounded-lg hover:bg-[#152d4a] transition-colors disabled:opacity-50">
                {loading ? '创建中...' : '创建工单'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
