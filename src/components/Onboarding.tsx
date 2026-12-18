import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Building2, Eye, EyeOff, KeyRound, Loader2, LogOut, RefreshCw } from 'lucide-react';
import type { AppState, ListOption } from '../types';
import { api, call, errorMessage } from '../lib/api';
import { ListPicker } from './ListPicker';

interface Props {
  state: AppState;
}

type Step = 'token' | 'workspace' | 'list';

function currentStep(state: AppState): Step {
  if (!state.auth.hasToken || state.auth.tokenInvalid || !state.auth.user) return 'token';
  if (!state.settings.teamId) return 'workspace';
  return 'list';
}

export function Onboarding({ state }: Props) {
  const step = currentStep(state);
  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
      <div className="w-full max-w-[460px] animate-pop-in">
        <div className="mb-6 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-b from-[#7c5cff] to-[#583ce0] shadow-lg shadow-[#7c5cff]/20 ring-1 ring-white/10" />
          <div>
            <h1 className="text-lg font-semibold tracking-tight">ClickUp Focus</h1>
            <p className="text-muted">Solo tus tareas. Sin ruido del equipo.</p>
          </div>
        </div>
        <Steps step={step} />
        {step === 'token' && <TokenStep state={state} />}
        {step === 'workspace' && <WorkspaceStep state={state} />}
        {step === 'list' && <ListStep state={state} />}
      </div>
    </div>
  );
}

function Steps({ step }: { step: Step }) {
  const items: Array<{ id: Step; label: string }> = [
    { id: 'token', label: 'Token' },
    { id: 'workspace', label: 'Workspace' },
    { id: 'list', label: 'Lista por defecto' },
  ];
  const idx = items.findIndex((i) => i.id === step);
  return (
    <div className="mb-4 flex items-center gap-2 text-[11px]">
      {items.map((it, i) => (
        <div key={it.id} className="flex items-center gap-2">
          <span
            className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] ${
              i < idx ? 'border-accent bg-accent text-white' : i === idx ? 'border-accent text-accent' : 'border-line text-faint'
            }`}
          >
            {i + 1}
          </span>
          <span className={i === idx ? 'text-fg' : 'text-faint'}>{it.label}</span>
          {i < items.length - 1 && <span className="mx-1 h-px w-6 bg-line" />}
        </div>
      ))}
    </div>
  );
}

function TokenStep({ state }: { state: AppState }) {
  const [token, setToken] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await call(api().connect(token));
      setToken('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-4 p-5">
      {state.auth.tokenInvalid && (
        <div className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          Tu token guardado ya no es válido. Introduce uno nuevo para seguir sincronizando.
        </div>
      )}
      <div>
        <label className="label" htmlFor="token">
          Personal API Token
        </label>
        <div className="relative">
          <KeyRound size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            id="token"
            autoFocus
            type={show ? 'text' : 'password'}
            className="input pl-8 pr-9 font-mono text-[12px]"
            placeholder="pk_12345678_ABCDEFGHIJ…"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          <button
            type="button"
            className="absolute right-1 top-1/2 -translate-y-1/2 icon-btn h-6 w-6"
            onClick={() => setShow((s) => !s)}
            title={show ? 'Ocultar' : 'Mostrar'}
          >
            {show ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-muted">
          En ClickUp ve a tu avatar → <b className="text-fg/80">Settings → Apps → API Token</b> y pulsa{' '}
          <i>Generate</i> o <i>Copy</i>. El token se guarda cifrado en este equipo y nunca sale del proceso principal.
        </p>
      </div>
      {error && <p className="text-[12px] text-danger">{error}</p>}
      <button type="submit" className="btn-primary w-full py-2" disabled={busy || !token.trim()}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
        Conectar y verificar
      </button>
    </form>
  );
}

function WorkspaceStep({ state }: { state: AppState }) {
  const [selected, setSelected] = useState<string | null>(state.workspaces[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await call(api().updateSettings({ teamId: selected }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card space-y-4 p-5">
      <ConnectedAs state={state} />
      <div>
        <span className="label">Workspace principal</span>
        <div className="space-y-1.5">
          {state.workspaces.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => setSelected(w.id)}
              className={`flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors ${
                selected === w.id ? 'border-accent/70 bg-accent-soft' : 'border-line bg-surface-2 hover:border-line-strong'
              }`}
            >
              <span
                className="flex h-7 w-7 items-center justify-center rounded-md text-[12px] font-semibold text-white"
                style={{ background: w.color ?? '#3f3f46' }}
              >
                {w.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="flex-1 truncate">{w.name}</span>
              <Building2 size={14} className="text-faint" />
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-muted">Puedes cambiarlo después en Ajustes.</p>
      </div>
      {error && <p className="text-[12px] text-danger">{error}</p>}
      <button className="btn-primary w-full py-2" disabled={!selected || busy} onClick={() => void next()}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
        Continuar
      </button>
    </div>
  );
}

function ListStep({ state }: { state: AppState }) {
  const [list, setList] = useState<ListOption | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hierarchy = state.hierarchy && state.hierarchy.teamId === state.settings.teamId ? state.hierarchy : null;
  const totalLists = hierarchy
    ? hierarchy.spaces.reduce((n, s) => n + s.lists.length + s.folders.reduce((m, f) => m + f.lists.length, 0), 0)
    : 0;

  const load = async (force: boolean) => {
    setLoading(true);
    setError(null);
    try {
      await call(api().getHierarchy(force));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!hierarchy) void load(false);
  }, [state.settings.teamId]);

  const finish = async (withList: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await call(api().updateSettings({ defaultListId: withList && list ? list.id : null, onboardingComplete: true }));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const workspace = state.workspaces.find((w) => w.id === state.settings.teamId);

  return (
    <div className="card space-y-4 p-5">
      <ConnectedAs state={state} />
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="label mb-0">Lista por defecto para captura rápida</span>
          <button className="btn-ghost px-1.5 py-0.5 text-[11px]" onClick={() => void load(true)} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Recargar
          </button>
        </div>
        <p className="mb-2 text-[12px] text-muted">
          Workspace: <span className="text-fg/85">{workspace?.name ?? '—'}</span>
          {state.workspaces.length > 1 && (
            <button className="ml-2 text-accent hover:underline" onClick={() => void call(api().updateSettings({ teamId: null }))}>
              Cambiar
            </button>
          )}
        </p>
        {loading && !hierarchy ? (
          <div className="flex items-center gap-2 py-6 text-muted">
            <Loader2 size={15} className="animate-spin" /> Cargando espacios y listas…
          </div>
        ) : (
          <ListPicker hierarchy={hierarchy} value={list?.id ?? null} onChange={setList} inline autoFocus />
        )}
      </div>
      {error && <p className="text-[12px] text-danger">{error}</p>}
      <div className="flex gap-2">
        {hierarchy && totalLists === 0 && (
          <button className="btn-outline flex-1 py-2" disabled={busy} onClick={() => void finish(false)}>
            Continuar sin lista
          </button>
        )}
        <button className="btn-primary flex-1 py-2" disabled={!list || busy} onClick={() => void finish(true)}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
          Empezar
        </button>
      </div>
    </div>
  );
}

function ConnectedAs({ state }: { state: AppState }) {
  const user = state.auth.user;
  if (!user) return null;
  return (
    <div className="flex items-center gap-3 rounded-md border border-line bg-surface-2 px-3 py-2">
      <Avatar name={user.username} color={user.color} src={user.profilePicture} size={28} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{user.username}</div>
        <div className="truncate text-[12px] text-muted">{user.email}</div>
      </div>
      <button className="icon-btn" title="Usar otro token" onClick={() => void call(api().disconnect())}>
        <LogOut size={14} />
      </button>
    </div>
  );
}

export function Avatar({
  name,
  color,
  src,
  size = 22,
}: {
  name: string;
  color: string | null;
  src: string | null;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        onError={() => setFailed(true)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: color ?? '#52525b', fontSize: Math.max(9, size * 0.4) }}
    >
      {initials}
    </span>
  );
}
