import { registerPlugin } from '@capacitor/core';

export interface LocalTransportPlugin {
  checkBluetoothSupport(): Promise<{ supported: boolean; leSupported: boolean; message: string }>;
  requestBluetoothPermissions(): Promise<{ granted: boolean; message: string }>;
}

const LocalTransport = registerPlugin<LocalTransportPlugin>('LocalTransport', {
  web: {
    checkBluetoothSupport: async () => ({ supported: false, leSupported: false, message: 'Web fallback' }),
    requestBluetoothPermissions: async () => ({ granted: false, message: 'Web fallback' })
  }
});

export default LocalTransport;
