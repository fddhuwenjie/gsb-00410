import { History, UserPlus, Edit3, Send, RotateCcw, Archive, type LucideIcon } from 'lucide-react';
import type { TicketEvent, TicketEventType, TicketEventDetail } from '@/types';

const eventIconMap: Record<TicketEventType, LucideIcon> = {
  '分配': UserPlus,
  '条款审阅': Edit3,
  '提交': Send,
  '退回': RotateCcw,
  '归档': Archive,
};

const eventColorMap: Record<TicketEventType, string> = {
  '分配': 'bg-purple-500',
  '条款审阅': 'bg-blue-500',
  '提交': 'bg-[#1e3a5f]',
  '退回': 'bg-red-500',
  '归档': 'bg-green-600',
};

function parseDetail(detail: string): TicketEventDetail {
  try {
    return JSON.parse(detail) as TicketEventDetail;
  } catch {
    return { note: detail };
  }
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function EventTimeline({ events }: { events: TicketEvent[] }) {
  const ordered = [...events].reverse();

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-6">
      <h2 className="text-base font-bold text-[#1e3a5f] mb-4 flex items-center gap-2">
        <History className="w-5 h-5" />
        工单操作时间线
      </h2>

      {ordered.length === 0 ? (
        <div className="text-center py-8 text-gray-400 text-sm">暂无操作记录</div>
      ) : (
        <div>
          {ordered.map((ev, idx) => {
            const detail = parseDetail(ev.detail);
            const Icon = eventIconMap[ev.eventType];
            const isLast = idx === ordered.length - 1;
            return (
              <div key={ev.id} className="flex gap-3 pb-5 last:pb-0 relative">
                {!isLast && <div className="absolute left-4 top-9 bottom-0 w-px bg-gray-200" />}
                <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 z-10 ${eventColorMap[ev.eventType]}`}>
                  <Icon className="w-4 h-4 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-gray-800 text-sm">{ev.eventType}</span>
                    <span className="text-xs text-gray-400">操作者：{ev.operator}</span>
                    {detail.version !== undefined && (
                      <span className="px-1.5 py-0.5 bg-indigo-50 text-indigo-600 text-xs rounded font-medium">
                        第{detail.version}版
                      </span>
                    )}
                    <span className="text-xs text-gray-400 ml-auto">{formatTime(ev.createdAt)}</span>
                  </div>

                  {ev.fromStatus && ev.toStatus && ev.fromStatus !== ev.toStatus && (
                    <div className="text-xs text-gray-500 mt-1">
                      状态：{ev.fromStatus} <span className="mx-0.5">→</span> {ev.toStatus}
                    </div>
                  )}

                  {ev.eventType === '退回' && detail.reason && (
                    <div className="mt-2 p-2.5 bg-red-50 border border-red-100 rounded-lg text-sm text-red-700">
                      <span className="font-medium">退回原因：</span>{detail.reason}
                    </div>
                  )}

                  {ev.eventType !== '退回' && detail.note && (
                    <p className="text-sm text-gray-600 mt-1">{detail.note}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
