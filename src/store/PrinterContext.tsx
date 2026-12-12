import React, { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { Alert } from 'react-native';
import type { PrinterConnection } from '../api/connection';
import type { ConnectionSnapshot, PrinterConfig } from '../api/types';
import { errorMessage } from '../lib/format';

export interface PrinterCtx {
  config: PrinterConfig;
  conn: PrinterConnection | undefined;
  snap: ConnectionSnapshot;
}

const Ctx = createContext<PrinterCtx | null>(null);

export function PrinterProvider({ value, children }: { value: PrinterCtx; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrinter(): PrinterCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePrinter outside a printer screen');
  return v;
}

/** Run a printer command, surface failures to the user, and expose a busy flag. */
export function useRun() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
      return true;
    } catch (e) {
      Alert.alert(`${label} failed`, errorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  }, []);
  return { run, busy };
}

export function confirm(title: string, message: string, action: string, onYes: () => void, destructive = false) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: destructive ? 'destructive' : 'default', onPress: onYes },
  ]);
}
