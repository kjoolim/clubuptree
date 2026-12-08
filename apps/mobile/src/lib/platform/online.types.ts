export type OnlineStatus = {
  isOnline: boolean;
};

export type OnlineListener = (status: OnlineStatus) => void;

export type OnlineMonitor = {
  getStatus(): OnlineStatus;
  subscribe(listener: OnlineListener): () => void;
};
