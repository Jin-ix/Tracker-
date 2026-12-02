import { describe, it, expect, beforeEach } from 'vitest';

describe('Handheld Scanner & Keyboard-Wedge Parser', () => {
  it('correctly aggregates barcode keystrokes until Enter key', () => {
    let buffer = '';
    const events = ['P', 'R', 'T', '-', '2', '0', '2', '6', '-', '0', '0', '0', '0', '0', '1', 'Enter'];
    let scannedPayload = '';

    for (const key of events) {
      if (key === 'Enter') {
        scannedPayload = buffer;
        buffer = '';
      } else {
        buffer += key;
      }
    }

    expect(scannedPayload).toBe('PRT-2026-000001');
    expect(buffer).toBe('');
  });

  it('strips configured prefix/suffix characters from handheld barcode imagers', () => {
    const rawBarcode = ']C1PRT-2026-000001\r';
    // Clean prefix ']C1' and suffix '\r'
    const clean = rawBarcode.replace(/^\]C1/, '').replace(/[\r\n]+$/, '');
    expect(clean).toBe('PRT-2026-000001');
  });

  it('decodes standard pipe-delimited PT1 QR payload structure', () => {
    const payload = 'PT1|PRT-2026-000123|SH-4521|B|Drive Shaft|EN8|L-0911|SN-00123|1|PLANT-1|20261120|9F3A2C1D';
    const fields = payload.split('|');

    expect(fields.length).toBe(12);
    expect(fields[0]).toBe('PT1');
    expect(fields[1]).toBe('PRT-2026-000123');
    expect(fields[2]).toBe('SH-4521');
    expect(fields[4]).toBe('Drive Shaft');
    expect(fields[11]).toBe('9F3A2C1D');
  });
});
