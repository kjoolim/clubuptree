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
    // 첫 설치는 controller가 없어도 waiting이 잠깐 잡힐 수 있다. 이미 쓰던 워커가 있을 때만 새 버전이다.
    if (registration.waiting && registration.active) onWaiting(registration.waiting);
  };
  notifyIfWaiting();

  const watchInstalling = (installing: WaitingWorker | null) => {
    if (!installing) return;
    const onState = () => {
      if (installing.state === 'installed' && registration.waiting && registration.active) {
        onWaiting(registration.waiting);
      }
    };
    installing.addEventListener?.('statechange', onState);
    onState();
  };

  // register()가 끝난 뒤에 붙이면 updatefound를 놓칠 수 있다. 이미 설치 중이면 바로 본다.
  watchInstalling(registration.installing);

  const onUpdateFound = () => {
    watchInstalling(registration.installing);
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
