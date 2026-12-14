import {
  SKIP_WAITING_MESSAGE,
  applyWaitingUpdate,
  attachWaitingListener,
  type RegistrationLike,
  type WaitingWorker,
} from '../swUpdate';

describe('swUpdate', () => {
  it('이미 waiting이면 바로 알린다', () => {
    const waiting: WaitingWorker = { postMessage: jest.fn() };
    const registration: RegistrationLike = {
      waiting,
      installing: null,
      active: null,
      addEventListener: jest.fn(),
    };
    const onWaiting = jest.fn();
    attachWaitingListener(registration, onWaiting);
    expect(onWaiting).toHaveBeenCalledWith(waiting);
  });

  it('updatefound → installed 후 waiting을 알린다', () => {
    let stateChange: (() => void) | undefined;
    const installing: WaitingWorker = {
      state: 'installing',
      postMessage: jest.fn(),
      addEventListener: (_type, listener) => {
        stateChange = listener;
      },
    };
    const waiting: WaitingWorker = { postMessage: jest.fn() };
    let updateFound: (() => void) | undefined;
    const registration: RegistrationLike = {
      waiting: null,
      installing,
      active: null,
      addEventListener: (_type, listener) => {
        updateFound = listener;
      },
    };
    const onWaiting = jest.fn();
    attachWaitingListener(registration, onWaiting);
    expect(onWaiting).not.toHaveBeenCalled();

    updateFound?.();
    registration.waiting = waiting;
    installing.state = 'installed';
    stateChange?.();
    expect(onWaiting).toHaveBeenCalledWith(waiting);
  });

  it('applyWaitingUpdate는 SKIP_WAITING 후 controllerchange에서 reload한다', () => {
    const postMessage = jest.fn();
    const worker: WaitingWorker = { postMessage };
    let onChange: (() => void) | undefined;
    const container = {
      addEventListener: (_t: 'controllerchange', listener: () => void) => {
        onChange = listener;
      },
      removeEventListener: jest.fn(),
    };
    const reload = jest.fn();
    applyWaitingUpdate({ worker, container, reload });
    expect(postMessage).toHaveBeenCalledWith(SKIP_WAITING_MESSAGE);
    expect(reload).not.toHaveBeenCalled();
    onChange?.();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(container.removeEventListener).toHaveBeenCalled();
  });
});
