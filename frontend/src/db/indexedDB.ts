import Dexie, { Table } from 'dexie';

export interface OfflineScanRecord {
  id?: number;
  client_event_id: string;
  qr_payload?: string;
  part_id?: string;
  action: string;
  location: string;
  device: string;
  destination?: string;
  vehicle_number?: string;
  driver_name?: string;
  driver_phone?: string;
  quantity?: number;
  condition?: string;
  inspection_result?: string;
  notes?: string;
  timestamp: string;
  synced: boolean;
}

export class PartsTrackingDB extends Dexie {
  offlineScans!: Table<OfflineScanRecord, number>;

  constructor() {
    super('PartsTrackingDB');
    this.version(1).stores({
      offlineScans: '++id, client_event_id, part_id, action, location, synced, timestamp'
    });
  }
}

export const db = new PartsTrackingDB();
