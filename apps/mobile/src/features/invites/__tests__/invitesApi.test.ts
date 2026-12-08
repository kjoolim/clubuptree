import { createInvite, previewInvite } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe('TC-APP-INV-01 invites api', () => {
  beforeEach(() => mockRpc.mockReset());

  it('createInvite는 code·url을 검증한다', async () => {
    mockRpc.mockResolvedValue({
      data: {
        code: 'AB2CD3',
        url: '/invite/AB2CD3',
        id: 'c1111111-1111-4111-8111-111111111111',
      },
      error: null,
    });
    await expect(createInvite({ clubId: 'c1111111-1111-4111-8111-111111111111' })).resolves.toEqual({
      code: 'AB2CD3',
      url: '/invite/AB2CD3',
      id: 'c1111111-1111-4111-8111-111111111111',
    });
  });

  it('previewInvite는 클럽 공개 정보를 파싱한다', async () => {
    mockRpc.mockResolvedValue({
      data: {
        code: 'AB2CD3',
        club: {
          id: 'c1111111-1111-4111-8111-111111111111',
          name: '굿샷',
          sport: 'golf',
          region: '서울',
          emblem_path: null,
          intro: null,
        },
        member_count: 12,
        requires_bylaw_consent: false,
        require_real_name: true,
        join_mode: 'approval',
      },
      error: null,
    });
    await expect(previewInvite('AB2CD3')).resolves.toMatchObject({
      club: { name: '굿샷' },
      member_count: 12,
    });
  });
});
