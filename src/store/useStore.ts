import { create } from 'zustand';
import type { Ticket, Clause, ContractVersion, VersionDiff, DashboardStats, ReportData, TicketStatus, ContractType, RiskLevel, ClauseStatus, TicketEvent } from '@/types';

const API_BASE = '/api';

interface TicketFilters {
  status?: TicketStatus;
  contractType?: ContractType;
  search?: string;
}

interface ClauseFilters {
  riskLevel?: RiskLevel;
  clauseStatus?: ClauseStatus;
  responsibleParty?: string;
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: string;
}

function toCamelCase(str: string): string {
  return str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function transformKeys<T>(obj: unknown): T {
  if (obj === null || obj === undefined) return obj as T;
  if (Array.isArray(obj)) return obj.map(transformKeys) as T;
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(obj as Record<string, unknown>)) {
      result[toCamelCase(key)] = transformKeys((obj as Record<string, unknown>)[key]);
    }
    return result as T;
  }
  return obj as T;
}

function mapTicket(raw: Record<string, unknown>): Ticket {
  const t = transformKeys<Record<string, unknown>>(raw);
  return {
    id: t.id as string,
    contractName: t.contractName as string,
    contractAmount: t.contractAmount as number,
    partyA: t.partyA as string,
    partyB: t.partyB as string,
    contractType: t.contractType as ContractType,
    status: t.status as TicketStatus,
    assignee: t.assignee as string | null,
    currentVersion: t.currentVersion as number,
    createdAt: t.createdAt as string,
    updatedAt: t.updatedAt as string,
    returnedAt: t.returnedAt as string | null,
    returnReason: t.returnReason as string | null,
    archivedAt: t.archivedAt as string | null,
  };
}

function mapClause(raw: Record<string, unknown>): Clause {
  const t = transformKeys<Record<string, unknown>>(raw);
  return {
    id: t.id as string,
    ticketId: t.ticketId as string,
    version: t.version as number,
    clauseIndex: t.clauseIndex as number,
    clauseTitle: t.clauseTitle as string,
    clauseContent: t.clauseContent as string,
    isRequired: !!t.isRequired,
    riskLevel: t.riskLevel as RiskLevel,
    reviewOpinion: (t.reviewOpinion as string) || '',
    responsibleParty: (t.responsibleParty as string) || '',
    clauseStatus: t.clauseStatus as ClauseStatus,
    reviewedAt: t.reviewedAt as string | null,
    reviewer: t.reviewer as string | null,
  };
}

function mapDashboardStats(raw: Record<string, unknown>): DashboardStats {
  const statusCounts = raw.status_counts as Record<string, number> | undefined;
  const riskDist = raw.risk_distribution as Record<string, number> | undefined;
  const recentActivity = raw.recent_activity as {
    recent_tickets?: Array<{ id: string; contract_name: string; status: string; updated_at: string }>;
    recent_returns?: Array<{ id: string; contract_name: string; reason: string; returned_at: string }>;
  } | undefined;
  return {
    totalTickets: Object.values(statusCounts || {}).reduce((s: number, v) => s + (v || 0), 0) as number,
    statusDistribution: {
      '新建': statusCounts?.['新建'] || 0,
      '已分配': statusCounts?.['已分配'] || 0,
      '审阅中': statusCounts?.['审阅中'] || 0,
      '已退回': statusCounts?.['已退回'] || 0,
      '待确认': statusCounts?.['待确认'] || 0,
      '已归档': statusCounts?.['已归档'] || 0,
    },
    riskDistribution: {
      '高': riskDist?.['高'] || 0,
      '中': riskDist?.['中'] || 0,
      '低': riskDist?.['低'] || 0,
      '无': riskDist?.['无'] || 0,
      '未审阅': riskDist?.['未审阅'] || 0,
    },
    highRiskUnclosed: (raw.high_risk_unclosed as number) || 0,
    recentActivity: [
      ...(recentActivity?.recent_tickets || []).map((t) => ({
        id: t.id,
        contractName: t.contract_name,
        action: `状态更新为${t.status}`,
        timestamp: t.updated_at,
      })),
      ...(recentActivity?.recent_returns || []).map((r) => ({
        id: r.id,
        contractName: r.contract_name,
        action: `退回修改: ${r.reason}`,
        timestamp: r.returned_at,
      })),
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 10),
  };
}

type RawDiffItem = {
  clause_index: number;
  change_type: 'added' | 'removed' | 'modified' | 'unchanged';
  v1_data?: Record<string, unknown>;
  v2_data?: Record<string, unknown>;
};

function mapVersionDiff(raw: Record<string, unknown>): VersionDiff {
  const added: Clause[] = [];
  const removed: Clause[] = [];
  const modified: Array<{ v1: Clause; v2: Clause }> = [];
  const unchanged: Clause[] = [];
  const diff = (raw.diff || []) as RawDiffItem[];

  for (const d of diff) {
    if (d.change_type === 'added' && d.v2_data) {
      added.push(mapClause({ ...d.v2_data, id: `added-${d.clause_index}`, ticket_id: '', version: raw.v2 as number }));
    } else if (d.change_type === 'removed' && d.v1_data) {
      removed.push(mapClause({ ...d.v1_data, id: `removed-${d.clause_index}`, ticket_id: '', version: raw.v1 as number }));
    } else if (d.change_type === 'modified' && d.v1_data && d.v2_data) {
      modified.push({
        v1: mapClause({ ...d.v1_data, id: `v1-${d.clause_index}`, ticket_id: '', version: raw.v1 as number }),
        v2: mapClause({ ...d.v2_data, id: `v2-${d.clause_index}`, ticket_id: '', version: raw.v2 as number }),
      });
    } else if (d.change_type === 'unchanged' && d.v1_data) {
      unchanged.push(mapClause({ ...d.v1_data, id: `unchanged-${d.clause_index}`, ticket_id: '', version: raw.v1 as number }));
    }
  }

  return { added, removed, modified, unchanged };
}

function mapReportData(raw: Record<string, unknown>): ReportData {
  const ticket = raw.ticket as Record<string, unknown>;
  const clauses = (raw.clauses || []) as Record<string, unknown>[];
  const returnRecords = (raw.return_records || []) as Record<string, unknown>[];
  const riskSummary = raw.risk_summary as Record<string, number> | undefined;
  return {
    ticket: mapTicket(ticket),
    clauses: clauses.map(mapClause),
    returnRecords: returnRecords.map((r) => transformKeys(r)),
    riskSummary: {
      high: riskSummary?.['高'] || 0,
      medium: riskSummary?.['中'] || 0,
      low: riskSummary?.['低'] || 0,
      none: riskSummary?.['无'] || 0,
      unreviewed: riskSummary?.['未审阅'] || 0,
    },
  };
}

function mapTicketEvent(raw: Record<string, unknown>): TicketEvent {
  const t = transformKeys<Record<string, unknown>>(raw);
  let metadata: Record<string, unknown> = {};
  try {
    metadata = typeof t.metadata === 'string' ? JSON.parse(t.metadata as string) : (t.metadata as Record<string, unknown>) || {};
  } catch {
    metadata = {};
  }
  return {
    id: t.id as string,
    ticketId: t.ticketId as string,
    eventType: t.eventType as TicketEvent['eventType'],
    operator: t.operator as string,
    occurredAt: t.occurredAt as string,
    beforeStatus: (t.beforeStatus as string | null) ?? null,
    afterStatus: (t.afterStatus as string | null) ?? null,
    detail: (t.detail as string) || '',
    metadata,
  };
}

interface StoreState {
  tickets: Ticket[];
  currentTicket: Ticket | null;
  clauses: Clause[];
  versions: ContractVersion[];
  versionDiff: VersionDiff | null;
  dashboardStats: DashboardStats | null;
  reportData: ReportData | null;
  events: TicketEvent[];
  operator: string;
  loading: boolean;
  error: string | null;

  fetchTickets: (filters?: TicketFilters) => Promise<void>;
  fetchTicketById: (id: string) => Promise<void>;
  createTicket: (data: Partial<Ticket> & { clauses: string }) => Promise<Ticket | null>;
  archiveTicket: (id: string) => Promise<void>;
  assignTicket: (id: string, assignee: string) => Promise<void>;

  fetchClauses: (ticketId: string, filters?: ClauseFilters) => Promise<void>;
  updateClause: (ticketId: string, clauseId: string, data: Partial<Clause>) => Promise<void>;

  fetchVersions: (ticketId: string) => Promise<void>;
  compareVersions: (ticketId: string, v1: number, v2: number) => Promise<void>;

  submitReview: (ticketId: string) => Promise<void>;
  returnTicket: (ticketId: string, reason: string) => Promise<void>;

  fetchDashboardStats: () => Promise<void>;
  fetchReportData: (ticketId: string) => Promise<void>;

  fetchTicketEvents: (ticketId: string) => Promise<void>;

  setOperator: (name: string) => void;
  clearError: () => void;
}

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body: ApiResponse<T> = await res.json();
  if (!res.ok || !body.success) {
    throw new Error(body.error || `请求失败: ${res.status}`);
  }
  return body.data;
}

export const useStore = create<StoreState>((set, get) => ({
  tickets: [],
  currentTicket: null,
  clauses: [],
  versions: [],
  versionDiff: null,
  dashboardStats: null,
  reportData: null,
  events: [],
  operator: localStorage.getItem('contract_review_operator') || '',
  loading: false,
  error: null,

  fetchTickets: async (filters) => {
    set({ loading: true, error: null });
    try {
      const params = new URLSearchParams();
      if (filters?.status) params.set('status', filters.status);
      if (filters?.contractType) params.set('contractType', filters.contractType);
      if (filters?.search) params.set('search', filters.search);
      const qs = params.toString();
      const raw = await apiFetch<Record<string, unknown>[]>(`/tickets${qs ? `?${qs}` : ''}`);
      const tickets = (raw || []).map(mapTicket);
      set({ tickets, loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  fetchTicketById: async (id) => {
    set({ loading: true, error: null });
    try {
      const raw = await apiFetch<Record<string, unknown>>(`/tickets/${id}`);
      set({ currentTicket: mapTicket(raw), loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  createTicket: async (data) => {
    set({ loading: true, error: null });
    try {
      const clauseLines = data.clauses.split('\n').filter((l) => l.trim());
      const payload = {
        contract_name: data.contractName,
        contract_amount: data.contractAmount,
        party_a: data.partyA,
        party_b: data.partyB,
        contract_type: data.contractType,
        clauses: clauseLines.map((line, i) => ({
          clause_title: line.trim().replace(/^[第].*[条：:]\s*/, '') || `第${i + 1}条`,
          clause_content: line.trim(),
          is_required: i < 3,
        })),
      };
      const raw = await apiFetch<Record<string, unknown>>('/tickets', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const ticket = mapTicket(raw);
      const tickets = [...get().tickets, ticket];
      set({ tickets, loading: false });
      return ticket;
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
      return null;
    }
  },

  archiveTicket: async (id) => {
    const operator = get().operator.trim();
    if (!operator) {
      set({ error: '请先在顶部设置当前操作人' });
      return;
    }
    set({ loading: true, error: null });
    try {
      await apiFetch(`/tickets/${id}/archive`, {
        method: 'PUT',
        body: JSON.stringify({ operator }),
      });
      await get().fetchTicketById(id);
      await get().fetchTickets();
      await get().fetchTicketEvents(id);
      set({ loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  assignTicket: async (id, assignee) => {
    const operator = get().operator.trim();
    if (!operator) {
      set({ error: '请先在顶部设置当前操作人' });
      return;
    }
    set({ loading: true, error: null });
    try {
      await apiFetch(`/tickets/${id}/assign`, {
        method: 'PUT',
        body: JSON.stringify({ assignee, operator }),
      });
      await get().fetchTicketById(id);
      await get().fetchTickets();
      await get().fetchTicketEvents(id);
      set({ loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  fetchClauses: async (ticketId, filters) => {
    set({ loading: true, error: null });
    try {
      const params = new URLSearchParams();
      if (filters?.riskLevel) params.set('riskLevel', filters.riskLevel);
      if (filters?.clauseStatus) params.set('clauseStatus', filters.clauseStatus);
      if (filters?.responsibleParty) params.set('responsibleParty', filters.responsibleParty);
      const qs = params.toString();
      const raw = await apiFetch<Record<string, unknown>[]>(`/tickets/${ticketId}/clauses${qs ? `?${qs}` : ''}`);
      const clauses = (raw || []).map(mapClause);
      set({ clauses, loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  updateClause: async (ticketId, clauseId, data) => {
    const operator = get().operator.trim();
    if (!operator) {
      set({ error: '请先在顶部设置当前操作人' });
      return;
    }
    set({ error: null });
    try {
      const payload: Record<string, unknown> = { reviewer: operator };
      if (data.riskLevel !== undefined) payload.risk_level = data.riskLevel;
      if (data.reviewOpinion !== undefined) payload.review_opinion = data.reviewOpinion;
      if (data.responsibleParty !== undefined) payload.responsible_party = data.responsibleParty;
      if (data.clauseStatus !== undefined) payload.clause_status = data.clauseStatus;
      const raw = await apiFetch<Record<string, unknown>>(`/tickets/${ticketId}/clauses/${clauseId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const updated = mapClause(raw);
      const clauses = get().clauses.map((c) => (c.id === clauseId ? updated : c));
      set({ clauses });
      await get().fetchTicketById(ticketId);
      await get().fetchTicketEvents(ticketId);
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message });
    }
  },

  fetchVersions: async (ticketId) => {
    set({ loading: true, error: null });
    try {
      const raw = await apiFetch<Record<string, unknown>[]>(`/tickets/${ticketId}/versions`);
      const versions = (raw || []).map((v) => transformKeys<ContractVersion>(v));
      set({ versions, loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  compareVersions: async (ticketId, v1, v2) => {
    set({ loading: true, error: null });
    try {
      const raw = await apiFetch<Record<string, unknown>>(`/tickets/${ticketId}/versions/compare?v1=${v1}&v2=${v2}`);
      set({ versionDiff: mapVersionDiff(raw), loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  submitReview: async (ticketId) => {
    const operator = get().operator.trim();
    if (!operator) {
      set({ error: '请先在顶部设置当前操作人' });
      return;
    }
    set({ loading: true, error: null });
    try {
      await apiFetch(`/tickets/${ticketId}/submit`, {
        method: 'PUT',
        body: JSON.stringify({ submittedBy: operator }),
      });
      await get().fetchTicketById(ticketId);
      await get().fetchTickets();
      await get().fetchTicketEvents(ticketId);
      set({ loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  returnTicket: async (ticketId, reason) => {
    const operator = get().operator.trim();
    if (!operator) {
      set({ error: '请先在顶部设置当前操作人' });
      return;
    }
    set({ loading: true, error: null });
    try {
      await apiFetch(`/tickets/${ticketId}/return`, {
        method: 'PUT',
        body: JSON.stringify({ reason, returnedBy: operator }),
      });
      await get().fetchTicketById(ticketId);
      await get().fetchTickets();
      await get().fetchTicketEvents(ticketId);
      set({ loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  fetchDashboardStats: async () => {
    set({ loading: true, error: null });
    try {
      const raw = await apiFetch<Record<string, unknown>>('/dashboard/stats');
      set({ dashboardStats: mapDashboardStats(raw), loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  fetchReportData: async (ticketId) => {
    set({ loading: true, error: null });
    try {
      const raw = await apiFetch<Record<string, unknown>>(`/tickets/${ticketId}/report`);
      set({ reportData: mapReportData(raw), loading: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message, loading: false });
    }
  },

  fetchTicketEvents: async (ticketId) => {
    try {
      const raw = await apiFetch<Record<string, unknown>[]>(`/tickets/${ticketId}/events`);
      const events = (raw || []).map(mapTicketEvent);
      set({ events });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请求失败';
      set({ error: message });
    }
  },

  setOperator: (name: string) => {
    const trimmed = name.trim();
    localStorage.setItem('contract_review_operator', trimmed);
    set({ operator: trimmed });
  },

  clearError: () => set({ error: null }),
}));
