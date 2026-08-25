## 1. 架构设计

```mermaid
graph TB
    subgraph Frontend["前端层"]
        A["React + TypeScript + Tailwind"]
        B["Zustand 状态管理"]
        C["React Router 路由"]
    end
    subgraph Backend["后端层"]
        D["Express + TypeScript"]
        E["RESTful API"]
        F["业务校验中间件"]
    end
    subgraph Data["数据层"]
        G["SQLite 持久化存储"]
        H["文件系统（导出报告）"]
    end
    A --> E
    B --> A
    C --> A
    E --> F
    F --> D
    D --> G
    D --> H
```

## 2. 技术说明
- 前端：React@18 + Tailwind CSS@3 + Vite
- 初始化工具：vite-init
- 后端：Express@4 + TypeScript (ESM)
- 数据库：SQLite（通过 better-sqlite3），满足重启后数据一致性需求
- 状态管理：Zustand
- 路由：React Router DOM v6

## 3. 路由定义
| 路由 | 用途 |
|------|------|
| / | 工单管理页，展示工单列表和新建工单入口 |
| /review/:id | 合同审阅页，条款逐条审阅操作 |
| /dashboard | 风险看板页，风险分布和统计 |
| /compare/:id | 版本对比页，合同版本双栏对比 |
| /report/:id | 审阅报告页，报告预览和导出 |

## 4. API定义

### 4.1 工单管理
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/tickets | 获取工单列表（支持筛选参数） |
| POST | /api/tickets | 新建工单 |
| GET | /api/tickets/:id | 获取工单详情 |
| PUT | /api/tickets/:id/assign | 分配法务人员 |
| PUT | /api/tickets/:id/submit | 提交审阅 |
| PUT | /api/tickets/:id/return | 退回修改 |
| PUT | /api/tickets/:id/archive | 归档工单 |

### 4.2 条款审阅
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/tickets/:id/clauses | 获取条款列表（支持筛选） |
| PUT | /api/tickets/:id/clauses/:clauseId | 更新条款审阅结果 |

### 4.3 版本管理
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/tickets/:id/versions | 获取版本列表 |
| GET | /api/tickets/:id/versions/:versionId | 获取版本详情 |
| GET | /api/tickets/:id/versions/compare?v1=&v2= | 版本对比 |

### 4.4 报告导出
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/tickets/:id/report | 获取审阅报告数据 |
| GET | /api/tickets/:id/report/export?format=pdf|json | 导出报告文件 |

### 4.5 统计看板
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/dashboard/stats | 获取风险统计数据 |

### 4.6 TypeScript类型定义
```typescript
interface Ticket {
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

type ContractType = '采购合同' | '销售合同' | '服务合同' | '租赁合同' | '劳动合同' | '其他';
type TicketStatus = '新建' | '已分配' | '审阅中' | '已退回' | '待确认' | '已归档';

interface Clause {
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

type RiskLevel = '高' | '中' | '低' | '无' | '未审阅';
type ClauseStatus = '未审阅' | '已确认' | '已修改' | '已关闭';

interface ContractVersion {
  id: string;
  ticketId: string;
  version: number;
  clauses: Clause[];
  submittedAt: string;
  submittedBy: string;
  changeSummary: string;
}

interface ReturnRecord {
  id: string;
  ticketId: string;
  fromVersion: number;
  reason: string;
  returnedAt: string;
  returnedBy: string;
}

interface ExportIndex {
  id: string;
  ticketId: string;
  version: number;
  format: 'pdf' | 'json';
  fileName: string;
  filePath: string;
  exportedAt: string;
}
```

## 5. 服务端架构图

```mermaid
graph LR
    A["Controller 路由层"] --> B["Service 业务层"]
    B --> C["Repository 数据层"]
    C --> D["SQLite 数据库"]
    B --> E["Validator 校验器"]
    B --> F["VersionManager 版本管理"]
    B --> G["ReportGenerator 报告生成"]
```

## 6. 数据模型

### 6.1 数据模型定义

```mermaid
erDiagram
    Ticket ||--o{ Clause : contains
    Ticket ||--o{ ContractVersion : has
    Ticket ||--o{ ReturnRecord : has
    Ticket ||--o{ ExportIndex : has
    ContractVersion ||--o{ Clause : snapshots

    Ticket {
        string id PK
        string contractName
        number contractAmount
        string partyA
        string partyB
        string contractType
        string status
        string assignee
        number currentVersion
        string createdAt
        string updatedAt
        string returnedAt
        string returnReason
        string archivedAt
    }

    Clause {
        string id PK
        string ticketId FK
        number version
        number clauseIndex
        string clauseTitle
        string clauseContent
        boolean isRequired
        string riskLevel
        string reviewOpinion
        string responsibleParty
        string clauseStatus
        string reviewedAt
        string reviewer
    }

    ContractVersion {
        string id PK
        string ticketId FK
        number version
        string clausesSnapshot
        string submittedAt
        string submittedBy
        string changeSummary
    }

    ReturnRecord {
        string id PK
        string ticketId FK
        number fromVersion
        string reason
        string returnedAt
        string returnedBy
    }

    ExportIndex {
        string id PK
        string ticketId FK
        number version
        string format
        string fileName
        string filePath
        string exportedAt
    }
```

### 6.2 数据定义语言
```sql
CREATE TABLE tickets (
    id TEXT PRIMARY KEY,
    contract_name TEXT NOT NULL,
    contract_amount REAL NOT NULL,
    party_a TEXT NOT NULL,
    party_b TEXT NOT NULL,
    contract_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT '新建',
    assignee TEXT,
    current_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    returned_at TEXT,
    return_reason TEXT,
    archived_at TEXT
);

CREATE TABLE clauses (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    clause_index INTEGER NOT NULL,
    clause_title TEXT NOT NULL,
    clause_content TEXT NOT NULL,
    is_required INTEGER NOT NULL DEFAULT 0,
    risk_level TEXT NOT NULL DEFAULT '未审阅',
    review_opinion TEXT DEFAULT '',
    responsible_party TEXT DEFAULT '',
    clause_status TEXT NOT NULL DEFAULT '未审阅',
    reviewed_at TEXT,
    reviewer TEXT,
    FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);

CREATE TABLE contract_versions (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    clauses_snapshot TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    submitted_by TEXT NOT NULL,
    change_summary TEXT DEFAULT '',
    FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);

CREATE TABLE return_records (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    from_version INTEGER NOT NULL,
    reason TEXT NOT NULL,
    returned_at TEXT NOT NULL,
    returned_by TEXT NOT NULL,
    FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);

CREATE TABLE export_indices (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    format TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    exported_at TEXT NOT NULL,
    FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);

CREATE INDEX idx_clauses_ticket_version ON clauses(ticket_id, version);
CREATE INDEX idx_contract_versions_ticket ON contract_versions(ticket_id);
CREATE INDEX idx_return_records_ticket ON return_records(ticket_id);
CREATE INDEX idx_export_indices_ticket ON export_indices(ticket_id);
CREATE INDEX idx_tickets_status ON tickets(status);
```
