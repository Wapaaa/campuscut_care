import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Home,
  Loader2,
  MessageCircle,
  RefreshCw,
  Scissors,
  Search,
  Store,
  Wallet,
  XCircle
} from 'lucide-react';
import { updateOrderStatus } from '../services/api';
import { SkeletonBlock } from '../components/SkeletonBlock';
import type { Order, OrderStatus } from '../types';
import { formatRupiah } from '../utils/geo';
import {
  createOrderWhatsAppLink,
  formatOrderSummary,
  formatWibDateTime
} from '../utils/orderSummary';

interface OrdersPageProps {
  orders: Order[];
  loading: boolean;
  canManage: boolean;
  metricsReady: boolean;
  authToken?: string;
  onRefresh: () => void;
  onOrderUpdated: (updated: Order) => void;
}

const STATUS_FILTERS: { id: OrderStatus | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'Semua' },
  { id: 'PENDING', label: 'PENDING' },
  { id: 'PAID', label: 'PAID' },
  { id: 'CANCELLED', label: 'CANCELLED' }
];

function StatusBadge({ status }: { status: OrderStatus }) {
  if (status === 'PAID') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        PAID
      </span>
    );
  }
  if (status === 'CANCELLED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300">
        <XCircle className="h-3 w-3" />
        CANCELLED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300">
      <Clock className="h-3 w-3" />
      PENDING
    </span>
  );
}

function OrderListSkeleton() {
  return (
    <div role="status" aria-label="Memuat daftar pesanan">
      <span className="sr-only">Memuat daftar pesanan...</span>
      <div className="hidden overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 p-4 lg:block">
        <div className="space-y-4">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="grid grid-cols-6 gap-4 border-b border-slate-800/70 pb-4">
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:hidden">
        {Array.from({ length: 3 }, (_, index) => (
          <div
            key={index}
            className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
            aria-hidden="true"
          >
            <SkeletonBlock className="h-4 w-28" />
            <SkeletonBlock className="h-5 w-44" />
            <SkeletonBlock className="h-20 w-full" />
            <SkeletonBlock className="h-9 w-36" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function OrdersPage({
  orders,
  loading,
  canManage,
  metricsReady,
  authToken,
  onRefresh,
  onOrderUpdated
}: OrdersPageProps) {
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<number | null>(null);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesStatus = statusFilter === 'ALL' || order.status === statusFilter;
      const matchesQuery =
        !q ||
        order.order_code.toLowerCase().includes(q) ||
        order.customer_name.toLowerCase().includes(q) ||
        order.customer_phone.toLowerCase().includes(q) ||
        order.booth_name.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [orders, statusFilter, searchQuery]);

  const pendingOrders = orders.filter((order) => order.status === 'PENDING').length;
  const paidOrders = orders.filter((order) => order.status === 'PAID');
  const totalRevenue = paidOrders.reduce((sum, order) => {
    const price = Number(order.total_price);
    return sum + (Number.isFinite(price) ? price : 0);
  }, 0);
  const stats = [
    {
      label: 'Total Pesanan',
      value: String(orders.length),
      sub: 'Semua layanan tercatat',
      icon: Scissors,
      accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20'
    },
    {
      label: 'Menunggu Bayar',
      value: String(pendingOrders),
      sub: 'Status PENDING',
      icon: Clock,
      accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20'
    },
    {
      label: 'Pesanan Lunas',
      value: String(paidOrders.length),
      sub: 'Status PAID',
      icon: CheckCircle2,
      accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    },
    {
      label: 'Pendapatan Lunas',
      value: formatRupiah(totalRevenue),
      sub: 'Total omzet terverifikasi',
      icon: Wallet,
      accent: 'text-teal-300 bg-teal-500/10 border-teal-500/20'
    }
  ];

  const handleStatusChange = async (
    orderId: number,
    nextStatus: Extract<OrderStatus, 'PAID' | 'CANCELLED'>
  ) => {
    if (!authToken) {
      setActionError('Sesi capster tidak tersedia. Silakan masuk kembali.');
      return;
    }

    setBusyId(orderId);
    setActionError(null);
    try {
      const response = await updateOrderStatus(orderId, nextStatus, authToken);
      onOrderUpdated(response.order);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal memperbarui status pesanan.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCopySummary = async (order: Order) => {
    try {
      await navigator.clipboard.writeText(formatOrderSummary(order));
      setCopiedOrderId(order.id);
      setActionError(null);
    } catch {
      setActionError('Gagal menyalin ringkasan. Periksa izin clipboard browser.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            {canManage ? 'Manajemen Pesanan' : 'Pesanan Saya'}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {canManage
              ? 'Pantau pesanan Home-Service & Booth, jarak tempuh (km), dan perbarui status pembayaran.'
              : 'Pantau status pesanan Home-Service dan Pop-Up Booth Anda.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang Data
        </button>
      </div>

      {canManage && (
        <section
          aria-label="Ringkasan pesanan Capster"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 transition hover:border-slate-700"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">{stat.label}</p>
                    <p className="mt-2 text-2xl font-bold text-white">
                      {metricsReady ? stat.value : '—'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{stat.sub}</p>
                  </div>
                  <div className={`rounded-xl border p-2.5 ${stat.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Filter & Pencarian */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => setStatusFilter(filter.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                statusFilter === filter.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kode, nama, booth..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {actionError}
        </div>
      )}

      {loading && orders.length === 0 ? (
        <OrderListSkeleton />
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center">
          <p className="text-sm font-semibold text-slate-300">
            {loading ? 'Memuat daftar pesanan...' : 'Belum ada pesanan pada filter ini.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Pesanan yang dibuat melalui menu Pesan Layanan akan muncul otomatis di sini.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 shadow-xl lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3.5">Kode &amp; Waktu</th>
                    <th className="px-4 py-3.5">Pelanggan</th>
                    <th className="px-4 py-3.5">Mode &amp; Booth</th>
                    <th className="px-4 py-3.5">Jarak</th>
                    <th className="px-4 py-3.5">Total Tarif</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredOrders.map((order) => {
                    const isBusy = busyId === order.id;
                    const isPending = order.status === 'PENDING';
                    const whatsappLink = createOrderWhatsAppLink(
                      order.customer_phone,
                      order
                    );
                    return (
                      <tr key={order.id} className="transition hover:bg-slate-800/35">
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-mono font-bold text-emerald-300">
                            {order.order_code}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Jadwal: {formatWibDateTime(order.scheduled_at)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-white">{order.customer_name}</p>
                          <p className="text-slate-400">{order.customer_phone}</p>
                          {order.address_detail && (
                            <p className="mt-1 max-w-[220px] truncate text-[11px] text-slate-500">
                              {order.address_detail}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-200">
                            {order.service_mode === 'HOME_SERVICE' ? (
                              <>
                                <Home className="h-3 w-3 text-amber-400" /> Home-Service
                              </>
                            ) : (
                              <>
                                <Store className="h-3 w-3 text-sky-400" /> Pop-Up Booth
                              </>
                            )}
                          </span>
                          <p className="mt-1 font-medium text-slate-300">{order.booth_name}</p>
                          <p className="text-[11px] text-slate-500">{order.service_type}</p>
                        </td>
                        <td className="px-4 py-3.5 align-top font-mono font-semibold text-slate-200">
                          {Number(order.distance_km).toFixed(2)} km
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-bold text-white">
                            {formatRupiah(order.total_price)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Ongkir: {formatRupiah(order.delivery_fee)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <StatusBadge status={order.status} />
                        </td>
                        <td className="px-4 py-3.5 text-right align-top">
                          {canManage && (
                            <div className="mb-2 flex justify-end gap-1.5">
                              {whatsappLink && (
                                <a
                                  href={whatsappLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/10"
                                >
                                  <MessageCircle className="h-3 w-3" />
                                  WhatsApp
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleCopySummary(order)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
                              >
                                <Copy className="h-3 w-3" />
                                {copiedOrderId === order.id ? 'Tersalin' : 'Salin'}
                              </button>
                            </div>
                          )}
                          {canManage && isPending ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStatusChange(order.id, 'PAID')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  'Lunasi'
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStatusChange(order.id, 'CANCELLED')}
                                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                              >
                                Batalkan
                              </button>
                            </div>
                          ) : canManage ? (
                            <span className="text-[11px] italic text-slate-500">Selesai</span>
                          ) : (
                            <span className="text-[11px] italic text-slate-500">
                              Dikelola capster
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile & Tablet Card View */}
          <div className="grid gap-4 lg:hidden">
            {filteredOrders.map((order) => {
              const isBusy = busyId === order.id;
              const isPending = order.status === 'PENDING';
              const whatsappLink = createOrderWhatsAppLink(
                order.customer_phone,
                order
              );
              return (
                <div
                  key={order.id}
                  className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 transition hover:border-slate-700 active:scale-[0.995]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-bold text-emerald-300">
                        {order.order_code}
                      </p>
                      <h3 className="text-sm font-bold text-white">{order.customer_name}</h3>
                      <p className="text-xs text-slate-400">{order.customer_phone}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Jadwal: {formatWibDateTime(order.scheduled_at)}
                      </p>
                    </div>
                    <StatusBadge status={order.status} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-xs">
                    <div>
                      <p className="text-slate-500">Mode Layanan</p>
                      <p className="font-semibold text-slate-200">
                        {order.service_mode === 'HOME_SERVICE'
                          ? 'Home-Service'
                          : 'Pop-Up Booth'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Jarak</p>
                      <p className="font-mono font-semibold text-emerald-300">
                        {Number(order.distance_km).toFixed(2)} km
                      </p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-slate-500">Booth Terhubung</p>
                      <p className="font-medium text-slate-200">{order.booth_name}</p>
                    </div>
                    {order.address_detail && (
                      <div className="col-span-2">
                        <p className="text-slate-500">Alamat</p>
                        <p className="text-slate-300">{order.address_detail}</p>
                      </div>
                    )}
                  </div>

                  {canManage && (
                    <div className="flex flex-wrap gap-2">
                      {whatsappLink && (
                        <a
                          href={whatsappLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp Pelanggan
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopySummary(order)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {copiedOrderId === order.id ? 'Tersalin' : 'Salin ringkasan'}
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div>
                      <p className="text-[11px] text-slate-400">Total Tarif</p>
                      <p className="text-base font-extrabold text-white">
                        {formatRupiah(order.total_price)}
                      </p>
                    </div>

                    {canManage && isPending && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(order.id, 'PAID')}
                          className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                        >
                          {isBusy ? 'Memproses...' : 'Lunasi'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(order.id, 'CANCELLED')}
                          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          Batalkan
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
