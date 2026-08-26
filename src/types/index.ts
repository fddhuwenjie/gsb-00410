export type ContractType = '采购合同' | '销售合同' | '服务合同' | '租赁合同' | '劳动合同' | '其他';
export type TicketStatus = '新建' | '已分配' | '审阅中' | '已退回' | '待确认' | '已归档';
export type RiskLevel = '高' | '中' | '低' | '无' | '未审阅';
export type ClauseStatus = '未审阅' | '已确认' | '已修改' | '已关闭';

export interface Ticket {
  id: string;
  contractName: string;
  contractAmount: number;
  partyA: string;
  partyB: string;
  contractType: ContractType;
  status: TicketStatus;
  assignee: string | null;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  returnedAt: string | null;
  returnReason: string | null;
  archivedAt: string | null;
}

export interface Clause {
  id: string;
  ticketId: string;
  version: number;
  clauseIndex: number;
  clauseTitle: string;
  clauseContent: string;
  isRequired: boolean;
  riskLevel: RiskLevel;
  reviewOpinion: string;
  responsibleParty: string;
  clauseStatus: ClauseStatus;
  reviewedAt: string | null;
  reviewer: string | null;
}

export interface ContractVersion {
  id: string;
  ticketId: string;
  version: number;
  clausesSnapshot: Clause[];
  submittedAt: string;
  submittedBy: string;
  changeSummary: string;
}

export interface ReturnRecord {
  id: string;
  ticketId: string;
  fromVersion: number;
  reason: string;
  returnedAt: string;
  returnedBy: string;
}

export interface ExportIndex {
  id: string;
  ticketId: string;
  version: number;
  format: 'pdf' | 'json';
  fileName: string;
  filePath: string;
  exportedAt: string;
}

export type TicketEventType = '分配' | '条款审阅' | '提交' | '退回' | '归档';

export interface TicketEvent {
  id: string;
  ticketId: string;
  eventType: TicketEventType;
  operator: string;
  fromStatus: string | null;
  toStatus: string | null;
  detail: string;
  createdAt: string;
}

export interface TicketEventDetail {
  note?: string;
  assignee?: string;
  clauseIndex?: number;
  clauseTitle?: string;
  changes?: string[];
  version?: number;
  fromVersion?: number;
  reason?: string;
}

export interface DashboardStats {
  totalTickets: number;
  statusDistribution: Record<TicketStatus, number>;
  riskDistribution: Record<RiskLevel, number>;
  highRiskUnclosed: number;
  recentActivity: Array<{ id: string; contractName: string; action: string; timestamp: string }>;
}

export interface ReportData {
  ticket: Ticket;
  clauses: Clause[];
  returnRecords: ReturnRecord[];
  riskSummary: { high: number; medium: number; low: number; none: number; unreviewed: number };
}

export interface VersionDiff {
  added: Clause[];
  removed: Clause[];
  modified: Array<{ v1: Clause; v2: Clause }>;
  unchanged: Clause[];
}
