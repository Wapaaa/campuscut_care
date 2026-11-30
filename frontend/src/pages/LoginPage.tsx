import { useState, type FormEvent } from 'react';
import { Loader2, Scissors, ShieldCheck, UserRound } from 'lucide-react';
import type { AppSession, StylistSession } from '../types';
import { normalizeIndonesianPhone } from '../utils/phone';

interface LoginPageProps {
  onSessionStart: (session: AppSession) => void;
  onStylistLogin: (fullName: string, password: string) => Promise<StylistSession>;
  notice?: string | null;
}

type LoginRole = 'CUSTOMER' | 'STYLIST';

export function LoginPage({ onSessionStart, onStylistLogin, notice }: LoginPageProps) {
  const [role, setRole] = useState<LoginRole | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const name = fullName.trim();
    if (name.length < 2) {
      setErrorMessage('Nama minimal 2 karakter.');
      return;
    }
    if (role === 'CUSTOMER') {
      const normalizedPhone = normalizeIndonesianPhone(phone);
      if (!normalizedPhone) {
        setErrorMessage('Masukkan nomor HP Indonesia yang valid, misalnya 08xxxxxxxxxx.');
        return;
      }
      onSessionStart({
        role: 'CUSTOMER',
        full_name: name,
        phone_number: normalizedPhone
      });
      return;
    }

    if (role !== 'STYLIST') return;
    if (!/^\d{8,64}$/.test(password)) {
      setErrorMessage('Password angka capster harus terdiri dari 8 sampai 64 digit.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await onStylistLogin(name, password);
      onSessionStart(session);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Login capster gagal. Coba lagi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <section className="w-full max-w-lg rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl sm:p-8">
        <div className="mb-7 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-slate-950">
            <Scissors className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-white">CampusCut &amp; Care</h1>
          <p className="mt-1 text-sm text-slate-400">Masuk tanpa email</p>
        </div>

        {notice && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-200"
          >
            {notice}
          </div>
        )}

        {!role ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setRole('CUSTOMER')}
              className="rounded-2xl border border-slate-700 bg-slate-950 p-5 text-left transition hover:border-emerald-500/60"
            >
              <UserRound className="h-6 w-6 text-emerald-400" />
              <span className="mt-3 block font-bold text-white">Masuk sebagai Customer</span>
              <span className="mt-1 block text-xs text-slate-400">Nama dan nomor HP</span>
            </button>
            <button
              type="button"
              onClick={() => setRole('STYLIST')}
              className="rounded-2xl border border-slate-700 bg-slate-950 p-5 text-left transition hover:border-sky-500/60"
            >
              <ShieldCheck className="h-6 w-6 text-sky-400" />
              <span className="mt-3 block font-bold text-white">Masuk sebagai Capster</span>
              <span className="mt-1 block text-xs text-slate-400">
                Nama Capster dan password angka
              </span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-white">
                {role === 'CUSTOMER' ? 'Masuk sebagai Customer' : 'Masuk sebagai Capster'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setRole(null);
                  setErrorMessage(null);
                }}
                className="text-xs font-semibold text-emerald-300 hover:text-emerald-200"
              >
                Ganti pilihan
              </button>
            </div>

            <label className="block text-xs font-medium text-slate-300">
              {role === 'STYLIST' ? 'Nama Capster' : 'Nama'}
              <input
                autoComplete={role === 'STYLIST' ? 'username' : 'name'}
                maxLength={100}
                required
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder={role === 'STYLIST' ? 'Nama sesuai akun Capster' : 'Nama Anda'}
              />
            </label>

            {role === 'CUSTOMER' && (
              <label className="block text-xs font-medium text-slate-300">
                Nomor HP
                <input
                  autoComplete="tel"
                  inputMode="tel"
                  required
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  placeholder="08xxxxxxxxxx"
                />
              </label>
            )}

            {role === 'STYLIST' && (
              <label className="block text-xs font-medium text-slate-300">
                Password angka
                <input
                  autoComplete="current-password"
                  inputMode="numeric"
                  maxLength={64}
                  required
                  type="password"
                  value={password}
                  onChange={(event) =>
                    setPassword(event.target.value.replace(/\D/g, '').slice(0, 64))
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm tracking-[0.3em] text-white focus:border-sky-500 focus:outline-none"
                  placeholder="8-64 digit"
                />
              </label>
            )}

            {errorMessage && (
              <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200">
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Memverifikasi...' : 'Masuk'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
