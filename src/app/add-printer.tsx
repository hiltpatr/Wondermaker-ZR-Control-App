import { router } from 'expo-router';
import React from 'react';
import { PrinterForm } from '../components/PrinterForm';
import { savePrinter } from '../store/printers';
import { Screen } from '../ui/kit';

export default function AddPrinter() {
  return (
    <Screen>
      <PrinterForm
        submitLabel="Add printer"
        onSubmit={async (cfg, key) => {
          await savePrinter(cfg, key);
          router.back();
        }}
      />
    </Screen>
  );
}
