import {
  CalendarPlus,
  ClipboardList,
  Home,
  Loader2,
  LogOut,
  Scissors,
  Wifi,
  WifiOff
} from 'lucide-react';
import type { ActivePage, UserRole } from '../types';

interface NavbarProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  pendingCount: number;
  apiOnline: boolean | null;
  role: UserRole;
  fullName: string;
  onLogout: () => void;
}

const NAV_ITEMS: { id: ActivePage; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'booking', label: 'Pesan Layanan', icon: CalendarPlus },
  { id: 'orders', label: 'Manajemen Pesanan', icon: ClipboardList }
];

export function Navbar({
  activePage,
  onNavigate,
  pendingCount,
  apiOnline,
  role,
  fullName,
  onLogout
}: NavbarProps) {
  const navItems =
    role === 'STYLIST' ? NAV_ITEMS.filter((item) => item.id !== 'booking') : NAV_ITEMS;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-3 text-left transition-opacity hover:opacity-90"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20">
              <Scissors className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white sm:text-lg">
                  CampusCut &amp; Care
                </span>
                <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline-flex">
                  Geospasial
                </span>
              </div>
              <p className="text-xs text-slate-400">UBB Balunijuk &amp; Pangkalpinang</p>
            </div>
          </button>

          <nav className="hidden items-center gap-1.5 md:flex" aria-label="Navigasi Utama">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.id === 'orders' && pendingCount > 0 && (
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300">
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden text-right text-xs sm:block">
              <span className="block font-semibold text-slate-200">{fullName}</span>
              <span className="text-slate-500">{role === 'STYLIST' ? 'Capster' : 'Customer'}</span>
            </span>
            <div
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
                apiOnline === true
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : apiOnline === false
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
              title={
                apiOnline === true
                  ? 'API dan koneksi database aktif'
                  : apiOnline === false
                    ? 'Health check API/database gagal'
                    : 'Memeriksa kesehatan API dan database'
              }
            >
              {apiOnline === true ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : apiOnline === false ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              <span className="hidden sm:inline">
                {apiOnline === true
                  ? 'API Aktif'
                  : apiOnline === false
                    ? 'API Bermasalah'
                    : 'Memeriksa API'}
              </span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300 sm:px-3"
              aria-label="Ganti peran atau keluar"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ganti Peran / Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        className={`fixed inset-x-0 bottom-0 z-40 grid ${
          navItems.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
        } border-t border-slate-800 bg-slate-950/95 px-2 py-1.5 backdrop-blur-md md:hidden`}
        aria-label="Navigasi Mobile"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition-colors ${
                isActive ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className="h-4 w-4" />
                {item.id === 'orders' && pendingCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-slate-950">
                    {pendingCount}
                  </span>
                )}
              </div>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
