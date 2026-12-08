import type { Session, User } from '@supabase/supabase-js';

export type Profile = {
  id: string;
  nickname: string;
  avatar_path: string | null;
  locale: string;
  timezone: string;
  distance_unit: 'm' | 'yd';
};

export type AuthProviderId = 'kakao' | 'google' | 'apple' | 'email';

export type AuthState = {
  ready: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  needsProfileSetup: boolean;
};

export type SignInEmailResult = {
  ok: true;
} | {
  ok: false;
  messageKey: string;
};
