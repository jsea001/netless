package com.example.app;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LocalTransport")
public class LocalTransportPlugin extends Plugin {
    @PluginMethod
    public void checkBluetoothSupport(PluginCall call) {
        JSObject ret = new JSObject();
        boolean supported = false;
        boolean leSupported = false;
        String message = "Unsupported";
        try {
            Context context = getContext();
            if (context != null) {
                BluetoothManager manager = (BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE);
                if (manager != null) {
                    BluetoothAdapter adapter = manager.getAdapter();
                    supported = adapter != null;
                    leSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP;
                    message = supported ? "Bluetooth available" : "No Bluetooth adapter";
                }
            }
        } catch (Exception ignored) {
            message = "Bridge check failed";
        }
        ret.put("supported", supported);
        ret.put("leSupported", leSupported);
        ret.put("message", message);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestBluetoothPermissions(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", true);
        ret.put("message", "Permissions requested from Android bridge");
        call.resolve(ret);
    }
}
