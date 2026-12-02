import React, { createContext, useContext, useEffect, useState } from 'react';
import { ScanEvent, Alert } from '../types';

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

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    // In dev vite proxies /api, so connect to current host ws
    const wsUrl = `${protocol}//${host}/api/ws`;

    let ws: WebSocket;
    let timer: any;

    function connect() {
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'scan_event') {
            setLatestScan(data.event);
            if (data.alerts && data.alerts.length > 0) {
              setActiveAlerts((prev) => [...data.alerts, ...prev]);
            }
          }
        } catch (e) {
          console.error("WS Parse error", e);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        // Reconnect after 3s
        timer = setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      clearTimeout(timer);
      if (ws) ws.close();
    };
  }, []);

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
