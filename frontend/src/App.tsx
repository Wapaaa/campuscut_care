import { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { BookingPage } from './pages/BookingPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { OrdersPage } from './pages/OrdersPage';
import {
  ApiResponseError,
  fetchBoothsAndZones,
  fetchApiHealth,
  fetchCustomerOrders,
  fetchStylistOrders,
  loginStylist
} from './services/api';
import type { ActivePage, AppSession, Booth, Order, ServiceZone } from './types';
import { DEFAULT_BOOTHS, DEFAULT_ZONES } from './utils/geo';

const SESSION_STORAGE_KEY = 'campuscut-care-session';

function getDataErrorMessage(error: unknown): string {
  if (!(error instanceof ApiResponseError)) {
    return error instanceof Error
      ? `Backend merespons, tetapi permintaan gagal: ${error.message}`
      : 'Backend merespons, tetapi data gagal dimuat.';
  }

  if (error.status === 401) {
    return 'Sesi tidak valid atau kedaluwarsa. Silakan masuk kembali.';
  }
  if (error.status === 403) {
    return 'Akses pesanan ditolak (403). Pastikan akun memiliki role STYLIST.';
  }
  if (error.status === 404) {
    return 'Endpoint pesanan tidak ditemukan (404). Pastikan backend terbaru berjalan.';
  }
  if (error.status >= 500) {
    return `Backend aktif, tetapi gagal memproses permintaan (HTTP ${error.status}). Periksa log server.`;
  }
  return `Permintaan API gagal (HTTP ${error.status}): ${error.message}`;
}

function readStoredSession(): AppSession | null {
  const rawSession = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (!rawSession) return null;

  try {
    const stored = JSON.parse(rawSession) as AppSession;
    if (
      stored.role === 'CUSTOMER' &&
      stored.full_name.trim().length >= 2 &&
      stored.phone_number.length > 0
    ) {
      return stored;
    }

    if (
      stored.role === 'STYLIST' &&
      Number.isInteger(stored.user_id) &&
      stored.token.length > 0 &&
      Date.parse(stored.expires_at) > Date.now()
    ) {
      return stored;
    }
  } catch {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  }

  window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  return null;
}

export function App() {
  const [session, setSession] = useState<AppSession | null>(readStoredSession);
  const [activePage, setActivePage] = useState<ActivePage>(() =>
    session?.role === 'STYLIST' ? 'orders' : 'home'
  );
  const [booths, setBooths] = useState<Booth[]>(DEFAULT_BOOTHS);
  const [zones, setZones] = useState<ServiceZone[]>(DEFAULT_ZONES);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadingBooths, setLoadingBooths] = useState(true);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [initialBoothId, setInitialBoothId] = useState<number | undefined>(undefined);
  const [bookingFormKey, setBookingFormKey] = useState(0);

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoadingOrders(true);
    setLoadingBooths(true);
    setDataError(null);
    try {
      await fetchApiHealth();
      setApiOnline(true);
    } catch (error) {
      setApiOnline(false);
      setDataError(
        error instanceof ApiResponseError
          ? `Backend/MySQL belum siap: ${error.message}`
          : 'Backend API belum terhubung. Pastikan backend berjalan dan proxy /api aktif.'
      );
      setLoadingBooths(false);
      setLoadingOrders(false);
      return;
    }

    try {
      const ordersRequest =
        session.role === 'STYLIST'
          ? fetchStylistOrders(session.token)
          : fetchCustomerOrders(session.phone_number);
      const [boothData, orderData] = await Promise.all([
        fetchBoothsAndZones(),
        ordersRequest
      ]);
      if (boothData.booths.length > 0) {
        setBooths(boothData.booths);
      }
      if (boothData.zones.length > 0) {
        setZones(boothData.zones);
      }
      setOrders(orderData);
    } catch (error) {
      setApiOnline(true);
      if (session.role === 'STYLIST' && error instanceof ApiResponseError && error.status === 401) {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
        setOrders([]);
        setSession(null);
        setActivePage('home');
        setLoginNotice('Sesi Capster tidak valid atau kedaluwarsa. Silakan masuk kembali.');
        return;
      }
      setDataError(getDataErrorMessage(error));
    } finally {
      setLoadingBooths(false);
      setLoadingOrders(false);
    }
  }, [session]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleStartBooking = (boothId?: number) => {
    if (session?.role !== 'CUSTOMER') return;
    setInitialBoothId(boothId);
    setActivePage('booking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (page: ActivePage) => {
    if (!session || (session.role === 'STYLIST' && page === 'booking')) return;
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSessionStart = (nextSession: AppSession) => {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    setActivePage(nextSession.role === 'STYLIST' ? 'orders' : 'home');
    setLoginNotice(null);
  };

  const handleLogout = () => {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setSession(null);
    setOrders([]);
    setActivePage('home');
    setDataError(null);
  };

  if (!session) {
    return (
      <LoginPage
        onSessionStart={handleSessionStart}
        onStylistLogin={loginStylist}
        notice={loginNotice}
      />
    );
  }

  const pendingCount = orders.filter((o) => o.status === 'PENDING').length;

  return (
    <div className="min-h-screen bg-slate-950 pb-24 text-slate-100 md:pb-12">
      <Navbar
        activePage={activePage}
        onNavigate={handleNavigate}
        pendingCount={pendingCount}
        apiOnline={apiOnline}
        role={session.role}
        fullName={session.full_name}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 sm:pt-8">
        {apiOnline === false && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-bold">Backend API belum terhubung</p>
              <p className="mt-0.5 text-amber-200/80">
                Peta dan koordinat booth tetap tampil menggunakan konfigurasi zona UBB Balunijuk
                &amp; Pangkalpinang. Jalankan server Express &amp; MySQL 8 di folder{' '}
                <code className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-amber-300">
                  backend/
                </code>{' '}
                untuk menyimpan dan mengelola pesanan secara langsung.
              </p>
            </div>
          </div>
        )}

        {dataError && apiOnline !== false && (
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {dataError}
          </div>
        )}

        <div key={activePage} className="page-enter">
          {activePage === 'home' && (
            <HomePage
              booths={booths}
              zones={zones}
              loadingBooths={loadingBooths}
              onStartBooking={handleStartBooking}
              onGoToOrders={() => handleNavigate('orders')}
            />
          )}

          {activePage === 'booking' && (
            session.role === 'CUSTOMER' && (
              <BookingPage
                key={bookingFormKey}
                booths={booths}
                zones={zones}
                initialBoothId={initialBoothId}
                customerProfile={session}
                onGoToOrders={() => handleNavigate('orders')}
                onStartNewBooking={() => setBookingFormKey((key) => key + 1)}
                onBookingCreated={(newOrder) => {
                  setOrders((prev) => [newOrder, ...prev]);
                  setApiOnline(true);
                }}
              />
            )
          )}

          {activePage === 'orders' && (
            <OrdersPage
              orders={orders}
              loading={loadingOrders}
              canManage={session.role === 'STYLIST'}
              metricsReady={apiOnline === true && !loadingOrders && !dataError}
              authToken={session.role === 'STYLIST' ? session.token : undefined}
              onRefresh={() => void loadData()}
              onOrderUpdated={(updated) =>
                setOrders((prev) =>
                  prev.map((item) => (item.id === updated.id ? updated : item))
                )
              }
            />
          )}
        </div>
      </main>
      <Footer
        activePage={activePage}
        role={session.role}
        booths={booths}
        zones={zones}
        onNavigate={handleNavigate}
      />
    </div>
  );
}

export default App;
