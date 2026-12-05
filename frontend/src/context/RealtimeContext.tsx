import React, { createContext, useContext, useEffect, useState } from 'react';
import { ScanEvent, Alert } from '../types';
import { useAuth } from './AuthContext';

interface RealtimeContextType {
  latestScan: ScanEvent | null;
  activeAlerts: Alert[];
  connected: boolean;
  clearAlert: (alertId: string) => void;
}

const RealtimeContext = createContext<RealtimeContextType>({
  latestScan: null,
  activeAlerts: [],
  connected: false,
  clearAlert: () => {}
});

export const RealtimeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [latestScan, setLatestScan] = useState<ScanEvent | null>(null);
  const [activeAlerts, setActiveAlerts] = useState<Alert[]>([]);
  const [connected, setConnected] = useState<boolean>(false);
  // The socket is authenticated with the session cookie, so it only opens for a signed-in
  // user and closes again on sign-out (instead of retrying forever on public pages).
  const signedIn = Boolean(useAuth().user);

  useEffect(() => {
    if (!signedIn) {
      setConnected(false);
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/api/ws`;

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let retryDelayMs = 3000;

    function connect() {
      if (disposed) return;

      try {
        ws = new WebSocket(wsUrl);
      } catch {
        scheduleReconnect();
        return;
      }

      const socket = ws;

      socket.onopen = () => {
        if (disposed) {
          socket.close();
          return;
        }
        retryDelayMs = 3000;
        setConnected(true);
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'scan_event') {
            setLatestScan(data.event);
            if (data.alerts && data.alerts.length > 0) {
              setActiveAlerts((prev) => [...data.alerts, ...prev]);
            }
          }
        } catch (e) {
          // Malformed frames are ignored; the server is the only sender on this socket.
        }
      };

      socket.onclose = (ev) => {
        setConnected(false);
        // 4401/4403 mean the session is no longer valid: stop retrying until sign-in.
        if (!disposed && ev.code !== 4401 && ev.code !== 4403) {
          scheduleReconnect();
        }
      };

      socket.onerror = () => {
        // Avoid calling ws.close() while CONNECTING; onclose handles reconnect cleanly.
      };
    }

    function scheduleReconnect() {
      if (disposed) return;
      reconnectTimer = setTimeout(connect, retryDelayMs);
      retryDelayMs = Math.min(30000, Math.round(retryDelayMs * 1.5));
    }

    // Small initial defer avoids React 18 StrictMode double-mount aborting an in-flight WebSocket handshake
    const startTimer = setTimeout(connect, 50);

    return () => {
      disposed = true;
      clearTimeout(startTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
      setConnected(false);
    };
  }, [signedIn]);

  const clearAlert = (alertId: string) => {
    setActiveAlerts((prev) => prev.filter((a) => a.id !== alertId));
  };

  return (
    <RealtimeContext.Provider value={{ latestScan, activeAlerts, connected, clearAlert }}>
      {children}
    </RealtimeContext.Provider>
  );
};

export const useRealtime = () => useContext(RealtimeContext);
