import { Clock, MapPin, MessageCircle } from 'lucide-react';
import type { ActivePage, Booth, ServiceZone, UserRole } from '../types';
import { BUSINESS_WHATSAPP_NUMBER } from '../utils/orderSummary';

interface FooterProps {
  activePage: ActivePage;
  role: UserRole;
  booths: Booth[];
  zones: ServiceZone[];
  onNavigate: (page: ActivePage) => void;
}

export function Footer({ activePage, role, booths, zones, onNavigate }: FooterProps) {
  const navItems: { id: ActivePage; label: string }[] = [
    { id: 'home', label: 'Beranda' },
    ...(role === 'CUSTOMER' ? [{ id: 'booking' as const, label: 'Pesan Layanan' }] : []),
    { id: 'orders', label: role === 'STYLIST' ? 'Manajemen Pesanan' : 'Pesanan Saya' }
  ];
  const activeBooths = booths.filter((booth) => booth.is_active);
  const activeZones = zones.filter((zone) => zone.is_active);
  const whatsappUrl = `https://wa.me/${BUSINESS_WHATSAPP_NUMBER}?text=${encodeURIComponent(
    'Halo CampusCut & Care, saya ingin bertanya mengenai layanan.'
  )}`;

  return (
    <footer className="mt-12 border-t border-slate-800/90 bg-slate-950/80">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-3">
              <img
                src="/logo.svg"
                alt=""
                aria-hidden="true"
                className="h-10 w-10 rounded-xl object-contain"
              />
              <div>
                <p className="font-bold tracking-tight text-white">CampusCut &amp; Care</p>
                <p className="text-xs text-slate-400">Layanan geospasial</p>
              </div>
            </div>
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-slate-400">
              Layanan cukur dan perawatan rambut area UBB Balunijuk &amp; Pangkalpinang.
            </p>
          </div>

          <nav aria-label="Navigasi Footer">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Navigasi Cepat
            </h2>
            <ul className="mt-3 space-y-2">
              {navItems.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    aria-current={activePage === item.id ? 'page' : undefined}
                    className={`rounded-md text-sm transition hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      activePage === item.id ? 'font-semibold text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Clock className="h-3.5 w-3.5 text-emerald-400" />
              Jam Layanan (WIB)
            </h2>
            {activeBooths.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {activeBooths.map((booth) => (
                  <li key={booth.id} className="text-xs text-slate-400">
                    <span className="block font-medium text-slate-300">{booth.name}</span>
                    <span>{booth.open_hours}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-slate-500">Jadwal booth belum tersedia.</p>
            )}
          </div>

          <div>
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <MapPin className="h-3.5 w-3.5 text-emerald-400" />
              Cakupan Layanan
            </h2>
            {activeZones.length > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {activeZones.map((zone) => (
                  <li key={zone.id} className="text-xs text-slate-400">
                    {zone.zone_name}
                    {zone.area_label ? ` · ${zone.area_label}` : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-slate-500">UBB Balunijuk &amp; Pangkalpinang</p>
            )}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <MessageCircle className="h-4 w-4" />
              Hubungi via WhatsApp
            </a>
          </div>
        </div>

        <div className="mt-8 border-t border-slate-800 pt-4 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} CampusCut &amp; Care. Hak cipta dilindungi.
        </div>
      </div>
    </footer>
  );
}
