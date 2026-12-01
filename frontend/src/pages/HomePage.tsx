import {
  ArrowRight,
  Compass,
  MapPin,
  ShieldCheck
} from 'lucide-react';
import { GeoMap } from '../components/GeoMap';
import { SkeletonBlock } from '../components/SkeletonBlock';
import type { Booth, ServiceZone } from '../types';

interface HomePageProps {
  booths: Booth[];
  zones: ServiceZone[];
  loadingBooths: boolean;
  onStartBooking: (defaultBoothId?: number) => void;
  onGoToOrders: () => void;
}

export function HomePage({
  booths,
  zones,
  loadingBooths,
  onStartBooking,
  onGoToOrders
}: HomePageProps) {
  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/50 p-6 shadow-2xl sm:p-8 lg:p-10">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="relative grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
              <Compass className="h-3.5 w-3.5" />
              Layanan Geospasial UBB Balunijuk &amp; Pangkalpinang
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              Cukur &amp; Perawatan Rambut On-Demand Langsung ke Kos atau Booth Kampus
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Pilih mode <span className="font-semibold text-emerald-300">Home-Service (Ke Kos)</span>{' '}
              dengan perhitungan jarak otomatis berbasis koordinat Haversine ke Pop-Up Booth
              terdekat, atau <span className="font-semibold text-sky-300">Datang ke Pop-Up Booth</span>{' '}
              tanpa biaya ongkir.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onStartBooking()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                Pesan Layanan Sekarang
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onGoToOrders}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-5 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                Lihat Manajemen Pesanan
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5 lg:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Skema Tarif Transparan
            </p>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-slate-400">Tarif Dasar Layanan</span>
                <span className="font-bold text-white">Rp 35.000</span>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-slate-400">Ongkir Home-Service</span>
                <span className="font-semibold text-emerald-300">Rp 2.000 / km</span>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-slate-400">Minimal Ongkir Kos</span>
                <span className="font-semibold text-amber-300">Rp 2.000</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Datang ke Pop-Up Booth</span>
                <span className="font-semibold text-sky-300">Gratis Ongkir</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Peta Zona & Daftar Pop-Up Booth */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white">Peta Zona &amp; Pop-Up Booth Aktif</h2>
              <p className="text-xs text-slate-400">
                Visualisasi cakupan spasial MySQL SRID 4326 area UBB Balunijuk dan Pangkalpinang
              </p>
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              {booths.length} Booth Aktif
            </span>
          </div>

          {loadingBooths ? (
            <div
              role="status"
              aria-label="Memuat peta booth"
              className="rounded-2xl border border-slate-800 bg-slate-900 p-3"
            >
              <SkeletonBlock className="h-[340px] w-full sm:h-[390px]" />
            </div>
          ) : (
            <GeoMap
              booths={booths}
              zones={zones}
              serviceMode="BOOTH"
              interactive={false}
              heightClass="h-[340px] sm:h-[390px]"
            />
          )}
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div>
            <h2 className="text-lg font-bold text-white">Pop-Up Booth &amp; Zona Layanan</h2>
            <p className="text-xs text-slate-400">
              Titik keberangkatan barber untuk layanan Home-Service maupun kunjungan langsung
            </p>
          </div>

          <div className="space-y-3">
            {loadingBooths
              ? Array.from({ length: 3 }, (_, index) => (
                  <div
                    key={`booth-skeleton-${index}`}
                    className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
                    aria-hidden="true"
                  >
                    <SkeletonBlock className="h-5 w-32" />
                    <SkeletonBlock className="h-4 w-48" />
                    <SkeletonBlock className="h-3 w-4/5" />
                    <SkeletonBlock className="h-8 w-full" />
                  </div>
                ))
              : booths.map((booth) => (
                  <div
                    key={booth.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 transition hover:-translate-y-0.5 hover:border-emerald-500/40 active:scale-[0.99]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <MapPin className="h-3 w-3" />
                          {booth.area_tag}
                        </span>
                        <h3 className="text-sm font-bold text-white">{booth.name}</h3>
                        <p className="text-xs leading-relaxed text-slate-400">{booth.address}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="text-slate-300">Jam: {booth.open_hours}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          [{booth.latitude.toFixed(4)}, {booth.longitude.toFixed(4)}]
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onStartBooking(booth.id)}
                        className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950"
                      >
                        Pesan di Sini
                      </button>
                    </div>
                  </div>
                ))}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Zona Cakupan Home-Service Aktif
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {zones.map((zone) => (
                <div
                  key={zone.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2"
                >
                  <p className="text-xs font-semibold text-white">{zone.zone_name}</p>
                  <p className="text-[11px] text-slate-400">{zone.area_label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
