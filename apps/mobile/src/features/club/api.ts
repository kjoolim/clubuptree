import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

export type ClubTemplate = 'event_first' | 'ranking_first' | 'community_first';
export type OperationMode = 'invite' | 'roster';

export type CreateClubSetup = {
  operation_mode?: OperationMode;
  readonly_share?: 'none' | 'cards' | 'link';
  term_name?: string;
  term_starts_on?: string;
  titles?: Array<{
    name: string;
    role: 'owner' | 'admin' | 'member';
    is_owner?: boolean;
    sort_order?: number;
  }>;
};

const clubIdSchema = z.string().uuid();

export async function createClub(input: {
  name: string;
  sport: 'golf' | 'jokgu';
  region?: string;
  country?: string;
  template: ClubTemplate;
  setup?: CreateClubSetup | null;
}): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('create_club', {
    p_name: input.name.trim(),
    p_sport: input.sport,
    p_region: input.region?.trim() || null,
    p_country: input.country ?? 'KR',
    p_template: input.template,
    p_setup: input.setup ?? null,
  });
  if (error) throw error;
  return clubIdSchema.parse(data);
}
