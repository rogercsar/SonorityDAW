import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DialogProvider } from './context/DialogContext';
import './index.css';

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[RootErrorBoundary]', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, background: '#09090b', color: '#f4f4f5', fontFamily: 'monospace', minHeight: '100vh' }}>
          <h2 style={{ color: '#f87171', marginBottom: 8 }}>Erro ao carregar Sonority.DAW</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, color: '#fca5a5' }}>{this.state.error.stack || this.state.error.message}</pre>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: 16, padding: '8px 16px', background: '#4f46e5', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}
          >
            Recarregar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <DialogProvider>
        <App />
      </DialogProvider>
    </RootErrorBoundary>
  </React.StrictMode>
);
