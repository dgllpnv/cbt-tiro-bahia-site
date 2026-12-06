import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import {
  Home,
  ClipboardList,
  Users,
  UserCheck,
  DollarSign,
  Building2,
  Package,
  Crosshair,
  FileText,
  Newspaper,
  Image as ImageIcon,
  Calendar,
  History,
  User,
  CreditCard,
  IdCard,
  Target,
  FileSpreadsheet,
  FileCheck,
  FileBarChart,
  Wallet,
  Download,
  X,
} from 'lucide-react';
import CbtLogo from '@/components/shared/CbtLogo';
import type { UserRole } from '@/types/user';

interface NavItem {
  name: string;
  href: string;
  icon: React.ReactNode;
  roles: UserRole[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Ordenacao do menu por afinidade — agrupada por dominio funcional para
// minimizar o esforco cognitivo de navegacao. Comeca em Dashboard (visao
// geral) e termina em Logs (auditoria). Cada bloco abaixo e um "cluster":
//
//  ASSOCIATE:
//    1. Visao geral .......... Inicio
//    2. Identidade ........... Meu Perfil, Carteirinha
//    3. Atividade do atirador  Historico de Treinos, Habitualidade
//    4. Financeiro/papelada .. Anuidade, Documentos
//    5. Calendario ........... Eventos
//
//  ADMIN/CASHIER:
//    1. Visao geral .......... Dashboard
//    2. Operacao financeira .. Caixa do dia, Lancamentos, Financeiro, Relatorios
//    3. Pessoas .............. Associados, Visitantes
//    4. Patrimonio ........... Equipamentos, Produtos, Dados do Clube
//    5. Conteudo do site ..... Noticias, Galeria do Site, Eventos
//    6. Auditoria ............ Logs
// ─────────────────────────────────────────────────────────────────────────────

const navItems: NavItem[] = [
  // ── ASSOCIATE ────────────────────────────────────────────────────────
  { name: 'Inicio', href: '/portal', icon: <Home size={20} />, roles: ['associate'] },
  { name: 'Meu Perfil', href: '/portal/perfil', icon: <User size={20} />, roles: ['associate'] },
  { name: 'Carteirinha', href: '/portal/carteirinha', icon: <IdCard size={20} />, roles: ['associate'] },
  { name: 'Historico de Treinos', href: '/portal/historico', icon: <History size={20} />, roles: ['associate'] },
  { name: 'Habitualidade', href: '/portal/habitualidade', icon: <Target size={20} />, roles: ['associate'] },
  { name: 'Anuidade', href: '/portal/anuidade', icon: <CreditCard size={20} />, roles: ['associate'] },
  { name: 'Documentos', href: '/portal/documentos', icon: <FileCheck size={20} />, roles: ['associate'] },
  { name: 'Eventos', href: '/portal/eventos', icon: <Calendar size={20} />, roles: ['associate'] },

  // ── ADMIN / CASHIER ──────────────────────────────────────────────────
  // Visao geral
  { name: 'Dashboard', href: '/admin', icon: <Home size={20} />, roles: ['admin', 'cashier'] },

  // Operacao financeira (cluster do caixa)
  { name: 'Caixa do dia', href: '/admin/caixa', icon: <Wallet size={20} />, roles: ['admin', 'cashier'] },
  { name: 'Lancamentos', href: '/admin/lancamentos', icon: <ClipboardList size={20} />, roles: ['admin', 'cashier'] },
  { name: 'Financeiro', href: '/admin/financeiro', icon: <DollarSign size={20} />, roles: ['admin'] },
  { name: 'Relatorios', href: '/admin/relatorios', icon: <FileBarChart size={20} />, roles: ['admin', 'cashier'] },

  // Lancamento retroativo de habitualidade — entre Relatorios e Associados
  // por pedido explicito (backlog). ADMIN e CASHIER (operacao de balcao).
  { name: 'Habitualidade Manual', href: '/admin/habitualidade-manual', icon: <Target size={20} />, roles: ['admin', 'cashier'] },
  { name: 'Envio PF (DPA Base)', href: '/admin/envio-pf', icon: <FileSpreadsheet size={20} />, roles: ['admin', 'cashier'] },

  // Pessoas
  { name: 'Associados', href: '/admin/associados', icon: <Users size={20} />, roles: ['admin', 'cashier'] },
  { name: 'Visitantes', href: '/admin/visitantes', icon: <UserCheck size={20} />, roles: ['admin', 'cashier'] },

  // Patrimonio / cadastros do clube
  { name: 'Equipamentos', href: '/admin/equipamentos', icon: <Crosshair size={20} />, roles: ['admin', 'cashier'] },
  { name: 'Produtos', href: '/admin/produtos', icon: <Package size={20} />, roles: ['admin', 'cashier'] },
  { name: 'Dados do Clube', href: '/admin/dados-clube', icon: <Building2 size={20} />, roles: ['admin', 'cashier'] },

  // Conteudo do site publico
  { name: 'Noticias', href: '/admin/noticias', icon: <Newspaper size={20} />, roles: ['admin', 'cashier'] },
  { name: 'Galeria do Site', href: '/admin/galeria', icon: <ImageIcon size={20} />, roles: ['admin', 'cashier'] },
  { name: 'Eventos', href: '/admin/eventos', icon: <Calendar size={20} />, roles: ['admin', 'cashier'] },

  // Auditoria — sempre por ultimo
  { name: 'Logs', href: '/admin/logs', icon: <FileText size={20} />, roles: ['admin'] },
  { name: 'Exportação dos dados', href: '/admin/exportacao', icon: <Download size={20} />, roles: ['admin'] },
];

interface PortalSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

const PortalSidebar = ({ isOpen, onClose }: PortalSidebarProps) => {
  const { user } = useAuth();
  const location = useLocation();

  const filteredItems = navItems.filter((item) => user && item.roles.includes(user.role));

  const isActive = (href: string) => {
    if (href === '/portal' || href === '/admin') {
      return location.pathname === href;
    }
    return location.pathname.startsWith(href);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="p-4 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 flex items-center justify-center flex-shrink-0">
            <CbtLogo className="w-full h-full" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-foreground font-military font-bold text-sm truncate">CBT</h2>
            <p className="text-cbt-orange text-xs font-tactical truncate">
              {user?.role === 'admin' ? 'ADMINISTRACAO'
                : user?.role === 'cashier' ? 'OPERADOR DE CAIXA'
                : 'PORTAL DO ASSOCIADO'}
            </p>
          </div>
          {onClose && (
            <button onClick={onClose} className="lg:hidden text-muted-foreground hover:text-foreground">
              <X size={20} />
            </button>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {filteredItems.map((item) => (
          <Link
            key={item.href}
            to={item.href}
            onClick={onClose}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg font-tactical text-sm transition-all duration-200 ${
              isActive(item.href)
                ? 'bg-cbt-orange/10 text-cbt-orange border border-cbt-orange/20'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
            }`}
          >
            {item.icon}
            <span>{item.name}</span>
          </Link>
        ))}
      </nav>

      {/* User info at bottom */}
      <div className="p-4 border-t border-border">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center">
            <User size={16} className="text-muted-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-foreground text-sm font-tactical truncate">{user?.fullName}</p>
            <p className="text-muted-foreground/80 text-xs font-tactical truncate">
              {user?.role === 'admin' ? 'Administrador'
                : user?.role === 'cashier' ? 'Operador de Caixa'
                : `Associado ${user?.memberNumber}`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-card border-r border-border">
        {sidebarContent}
      </aside>

      {/* Mobile overlay */}
      {isOpen && (
        <>
          <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={onClose} />
          <aside className="fixed inset-y-0 left-0 w-72 bg-card border-r border-border z-50 lg:hidden">
            {sidebarContent}
          </aside>
        </>
      )}
    </>
  );
};

export default PortalSidebar;
