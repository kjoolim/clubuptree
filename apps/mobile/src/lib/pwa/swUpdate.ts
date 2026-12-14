/** SW waiting → 사용자 확인 후 skipWaiting + reload (강제 리로드 금지). */

export type WaitingWorker = {
  postMessage: (message: unknown) => void;
  addEventListener?: (type: string, listener: () => void) => void;
  state?: string;
};

export type RegistrationLike = {
  waiting: WaitingWorker | null;
  installing: WaitingWorker | null;
  active: WaitingWorker | null;
  addEventListener: (type: 'updatefound', listener: () => void) => void;
  removeEventListener?: (type: 'updatefound', listener: () => void) => void;
  update?: () => Promise<void>;
};

export type ServiceWorkerContainerLike = {
  register: (scriptURL: string) => Promise<RegistrationLike>;
  getRegistration: () => Promise<RegistrationLike | undefined>;
  addEventListener: (type: 'controllerchange', listener: () => void) => void;
  removeEventListener: (type: 'controllerchange', listener: () => void) => void;
  controller?: unknown;
};

export const SW_SCRIPT_URL = '/sw.js';
export const SKIP_WAITING_MESSAGE = { type: 'SKIP_WAITING' } as const;

/** installing → installed(waiting) 전환을 감지해 콜백. */
export function attachWaitingListener(
  registration: RegistrationLike,
  onWaiting: (worker: WaitingWorker) => void,
): () => void {
  const notifyIfWaiting = () => {
    if (registration.waiting) onWaiting(registration.waiting);
  };
  notifyIfWaiting();

  const onUpdateFound = () => {
    const installing = registration.installing;
    if (!installing) return;
    const onState = () => {
      if (installing.state === 'installed' && registration.waiting) {
        onWaiting(registration.waiting);
      }
    };
    installing.addEventListener?.('statechange', onState);
  };

  registration.addEventListener('updatefound', onUpdateFound);
  return () => {
    registration.removeEventListener?.('updatefound', onUpdateFound);
  };
}

/** 대기 워커에 SKIP_WAITING을 보내고, controllerchange 후 reload를 호출한다. */
export function applyWaitingUpdate(options: {
  worker: WaitingWorker;
  container: Pick<ServiceWorkerContainerLike, 'addEventListener' | 'removeEventListener'>;
  reload: () => void;
}): void {
  const { worker, container, reload } = options;
  const onControllerChange = () => {
    container.removeEventListener('controllerchange', onControllerChange);
    reload();
  };
  container.addEventListener('controllerchange', onControllerChange);
  worker.postMessage(SKIP_WAITING_MESSAGE);
}
