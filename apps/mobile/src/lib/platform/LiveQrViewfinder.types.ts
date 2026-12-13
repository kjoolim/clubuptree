export type LiveQrCameraError = 'permission' | 'no-camera' | 'unavailable' | 'in-app';

export type LiveQrViewfinderProps = {
  active?: boolean;
  onCode: (value: string) => void;
  onError?: (kind: LiveQrCameraError) => void;
  accessibilityLabel: string;
};
