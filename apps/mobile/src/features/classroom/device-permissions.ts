import { PermissionsAndroid, Platform } from "react-native";

export interface DeviceAccess {
  camera: boolean;
  microphone: boolean;
}

/**
 * Asks the OS for camera and microphone access before joining, only for the devices the student
 * chose and the server allows. On iOS the system asks when the track starts (the usage strings
 * are in app.config.ts), so this resolves to the request as-is there.
 */
export async function requestDeviceAccess(wanted: DeviceAccess): Promise<DeviceAccess> {
  if (Platform.OS !== "android" || (!wanted.camera && !wanted.microphone)) return wanted;
  const asks = [
    ...(wanted.camera ? [PermissionsAndroid.PERMISSIONS.CAMERA] : []),
    ...(wanted.microphone ? [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] : []),
  ];
  const result = await PermissionsAndroid.requestMultiple(asks);
  const granted = (p: string) =>
    result[p as keyof typeof result] === PermissionsAndroid.RESULTS.GRANTED;
  return {
    camera: wanted.camera && granted(PermissionsAndroid.PERMISSIONS.CAMERA),
    microphone: wanted.microphone && granted(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO),
  };
}
