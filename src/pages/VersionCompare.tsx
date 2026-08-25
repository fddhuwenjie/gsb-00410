import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { GitCompare, Loader2, ArrowRight, Plus, Minus, RefreshCw, Equal } from 'lucide-react';
import { useStore } from '@/store/useStore';
import RiskBadge from '@/components/RiskBadge';

export default function VersionCompare() {
  const { id } = useParams<{ id: string }>();
  const { versions, versionDiff, loading, fetchVersions, compareVersions, fetchTicketById, currentTicket } = useStore();

  const [v1, setV1] = useState<number | ''>('');
  const [v2, setV2] = useState<number | ''>('');

  useEffect(() => {
    if (id) {
      fetchTicketById(id);
      fetchVersions(id);
    }
  }, [id]);

  const handleCompare = () => {
    if (id && v1 !== '' && v2 !== '') {
      compareVersions(id, v1, v2);
    }
  };

  const sortedVersions = [...versions].sort((a, b) => b.version - a.version);

  if (loading && !currentTicket) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-[#1e3a5f] animate-spin" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
        <h1 className="text-xl font-bold text-[#1e3a5f] mb-4 flex items-center gap-2">
          <GitCompare className="w-6 h-6" />
          版本对比
          {currentTicket && <span className="text-base font-normal text-gray-500">— {currentTicket.contractName}</span>}
        </h1>

        <div className="flex items-center gap-4 mb-4">
          <select
            value={v1}
            onChange={(e) => setV1(e.target.value ? Number(e.target.value) : '')}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none"
          >
            <option value="">选择版本 1</option>
            {sortedVersions.map((v) => (
              <option key={v.id} value={v.version}>版本 {v.version}</option>
            ))}
          </select>
          <ArrowRight className="w-5 h-5 text-gray-400" />
          <select
            value={v2}
            onChange={(e) => setV2(e.target.value ? Number(e.target.value) : '')}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-[#1e3a5f]/20 outline-none"
          >
            <option value="">选择版本 2</option>
            {sortedVersions.map((v) => (
              <option key={v.id} value={v.version}>版本 {v.version}</option>
            ))}
          </select>
          <button
            onClick={handleCompare}
            disabled={v1 === '' || v2 === ''}
            className="px-4 py-2 text-sm bg-[#1e3a5f] text-white rounded-lg hover:bg-[#152d4a] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            对比
          </button>
        </div>
      </div>

      {versionDiff && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-6">
            <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
              <h2 className="text-base font-bold text-[#1e3a5f] mb-4">版本 {v1}</h2>
              <div className="space-y-3">
                {versionDiff.unchanged.map((c) => (
                  <div key={c.id} className="p-3 rounded-lg border border-gray-100 bg-white">
                    <div className="flex items-center gap-2 mb-1">
                      <Equal className="w-4 h-4 text-gray-400" />
                      <span className="text-sm font-medium">{c.clauseTitle}</span>
                      <RiskBadge level={c.riskLevel} />
                    </div>
                    <p className="text-xs text-gray-500 line-clamp-2">{c.clauseContent}</p>
                  </div>
                ))}
                {versionDiff.modified.map(({ v1: cv1 }) => (
                  <div key={cv1.id} className="p-3 rounded-lg border border-amber-200 bg-amber-50">
                    <div className="flex items-center gap-2 mb-1">
                      <RefreshCw className="w-4 h-4 text-amber-500" />
                      <span className="text-sm font-medium">{cv1.clauseTitle}</span>
                      <RiskBadge level={cv1.riskLevel} />
                      <span className="text-xs text-amber-600 ml-auto">已修改</span>
                    </div>
                    <p className="text-xs text-gray-600 line-clamp-2">{cv1.clauseContent}</p>
                  </div>
                ))}
                {versionDiff.removed.map((c) => (
                  <div key={c.id} className="p-3 rounded-lg border border-red-200 bg-red-50">
                    <div className="flex items-center gap-2 mb-1">
                      <Minus className="w-4 h-4 text-red-500" />
                      <span className="text-sm font-medium line-through text-red-700">{c.clauseTitle}</span>
                      <span className="text-xs text-red-600 ml-auto">已删除</span>
                    </div>
                    <p className="text-xs text-red-600 line-clamp-2">{c.clauseContent}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
              <h2 className="text-base font-bold text-[#1e3a5f] mb-4">版本 {v2}</h2>
              <div className="space-y-3">
                {versionDiff.unchanged.map((c) => (
                  <div key={c.id} className="p-3 rounded-lg border border-gray-100 bg-white">
                    <div className="flex items-center gap-2 mb-1">
                      <Equal className="w-4 h-4 text-gray-400" />
                      <span className="text-sm font-medium">{c.clauseTitle}</span>
                      <RiskBadge level={c.riskLevel} />
                    </div>
                    <p className="text-xs text-gray-500 line-clamp-2">{c.clauseContent}</p>
                  </div>
                ))}
                {versionDiff.modified.map(({ v2: cv2 }) => (
                  <div key={cv2.id} className="p-3 rounded-lg border border-amber-200 bg-amber-50">
                    <div className="flex items-center gap-2 mb-1">
                      <RefreshCw className="w-4 h-4 text-amber-500" />
                      <span className="text-sm font-medium">{cv2.clauseTitle}</span>
                      <RiskBadge level={cv2.riskLevel} />
                      <span className="text-xs text-amber-600 ml-auto">已修改</span>
                    </div>
                    <p className="text-xs text-gray-600 line-clamp-2">{cv2.clauseContent}</p>
                  </div>
                ))}
                {versionDiff.added.map((c) => (
                  <div key={c.id} className="p-3 rounded-lg border border-green-200 bg-green-50">
                    <div className="flex items-center gap-2 mb-1">
                      <Plus className="w-4 h-4 text-green-500" />
                      <span className="text-sm font-medium text-green-700">{c.clauseTitle}</span>
                      <RiskBadge level={c.riskLevel} />
                      <span className="text-xs text-green-600 ml-auto">新增</span>
                    </div>
                    <p className="text-xs text-green-700 line-clamp-2">{c.clauseContent}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4">
            <div className="flex items-center gap-6 text-sm">
              <div className="flex items-center gap-1.5"><Plus className="w-4 h-4 text-green-500" /><span className="text-gray-600">新增: {versionDiff.added.length}</span></div>
              <div className="flex items-center gap-1.5"><Minus className="w-4 h-4 text-red-500" /><span className="text-gray-600">删除: {versionDiff.removed.length}</span></div>
              <div className="flex items-center gap-1.5"><RefreshCw className="w-4 h-4 text-amber-500" /><span className="text-gray-600">修改: {versionDiff.modified.length}</span></div>
              <div className="flex items-center gap-1.5"><Equal className="w-4 h-4 text-gray-400" /><span className="text-gray-600">未变: {versionDiff.unchanged.length}</span></div>
            </div>
          </div>
        </div>
      )}

      {!versionDiff && sortedVersions.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
          <h2 className="text-base font-bold text-[#1e3a5f] mb-4">版本时间线</h2>
          <div className="relative">
            <div className="absolute left-4 top-0 bottom-0 w-px bg-gray-200" />
            <div className="space-y-4">
              {sortedVersions.map((v) => (
                <div key={v.id} className="flex items-start gap-4 pl-8 relative">
                  <div className="absolute left-1.5 top-1.5 w-5 h-5 rounded-full bg-[#1e3a5f] flex items-center justify-center text-white text-xs font-bold">
                    {v.version}
                  </div>
                  <div className="flex-1 bg-gray-50 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm font-medium text-gray-800">版本 {v.version}</span>
                      <span className="text-xs text-gray-400">{new Date(v.submittedAt).toLocaleString('zh-CN')}</span>
                    </div>
                    <p className="text-sm text-gray-500">{v.changeSummary || '无变更说明'}</p>
                    <p className="text-xs text-gray-400 mt-1">提交人: {v.submittedBy}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {!versionDiff && sortedVersions.length === 0 && !loading && (
        <div className="text-center py-20 text-gray-400">暂无版本记录，请先提交审阅</div>
      )}
    </div>
  );
}
