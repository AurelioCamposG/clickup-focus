import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  error: Error | null;
}

/** Evita que un fallo de render deje la ventana en blanco; permite recuperarse sin reiniciar la app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[renderer] Error de interfaz', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="drag flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <AlertTriangle size={26} className="text-warn" />
        <div className="text-[15px] font-semibold">Algo salió mal en la interfaz</div>
        <div className="max-w-md break-words text-[12px] text-muted">{this.state.error.message}</div>
        <div className="no-drag flex gap-2">
          <button className="btn-outline" onClick={() => this.setState({ error: null })}>
            <RotateCcw size={13} /> Reintentar
          </button>
          <button className="btn-primary" onClick={() => window.location.reload()}>
            Recargar ventana
          </button>
        </div>
        <div className="text-[11px] text-faint">Tus datos están a salvo: se guardan en el proceso principal.</div>
      </div>
    );
  }
}
