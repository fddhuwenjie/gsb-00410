import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Scale, FileText, Search, BarChart3, GitCompare, FileDown, Menu, X, UserCircle2 } from 'lucide-react';
import { useStore } from '@/store/useStore';

const navItems = [
  { to: '/', icon: FileText, label: '工单管理' },
  { to: '/dashboard', icon: BarChart3, label: '风险看板' },
  { to: '/review/placeholder', icon: Search, label: '合同审阅' },
  { to: '/compare/placeholder', icon: GitCompare, label: '版本对比' },
  { to: '/report/placeholder', icon: FileDown, label: '审阅报告' },
];

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { operatorName, setOperatorName } = useStore();

  return (
    <div className="flex h-screen overflow-hidden bg-[#f8f9fa]">
      <aside
        className={`${
          sidebarOpen ? 'w-60' : 'w-0'
        } flex-shrink-0 bg-[#1e3a5f] text-white transition-all duration-300 overflow-hidden flex flex-col`}
      >
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
          <Scale className="w-7 h-7 text-[#e67e22]" />
          <span className="text-lg font-bold tracking-wide whitespace-nowrap">合同审阅系统</span>
        </div>
        <nav className="flex-1 py-4 space-y-1">
          {navItems.map((item) => (
            <NavLink
              key={item.label}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-5 py-3 mx-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#e67e22] text-white'
                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <item.icon className="w-5 h-5 flex-shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="px-5 py-4 border-t border-white/10 text-xs text-white/40 whitespace-nowrap">
          © 2026 合同审阅系统
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="flex items-center h-14 px-4 bg-white border-b border-gray-200 shadow-sm">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
          >
            {sidebarOpen ? <X className="w-5 h-5 text-gray-600" /> : <Menu className="w-5 h-5 text-gray-600" />}
          </button>
          <div className="ml-4 text-sm text-gray-500 hidden sm:block">法律合同条款审阅工单管理系统</div>
          <div className="ml-auto flex items-center gap-2">
            <UserCircle2 className="w-5 h-5 text-[#1e3a5f]" />
            <input
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="当前操作人姓名（必填）"
              className={`w-48 px-3 py-1.5 text-sm border rounded-lg outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 ${
                operatorName ? 'border-gray-200' : 'border-red-300 bg-red-50'
              }`}
              title="执行分配、审阅、提交、退回、归档等操作前必须填写实际操作人"
            />
          </div>
        </header>
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
