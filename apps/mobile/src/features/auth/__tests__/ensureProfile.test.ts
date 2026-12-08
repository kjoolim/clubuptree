import { ensureProfile } from '../api';

const mockFrom = jest.fn();
const mockGetUser = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
    auth: { getUser: (...args: unknown[]) => mockGetUser(...args) },
  }),
}));

describe('TC-APP-AUTH-01 ensureProfile', () => {
  beforeEach(() => {
    mockFrom.mockReset();
    mockGetUser.mockReset();
  });

  it('기존 프로필이 있으면 그대로 반환한다', async () => {
    const existing = {
      id: 'a1111111-1111-4111-8111-111111111111',
      nickname: '민수',
      avatar_path: null,
      locale: 'ko',
      timezone: 'Asia/Seoul',
      distance_unit: 'm' as const,
    };
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: existing, error: null }),
        }),
      }),
    });

    await expect(ensureProfile(existing.id)).resolves.toEqual(existing);
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('없으면 카카오 메타데이터로 닉네임·사진을 채워 생성한다', async () => {
    const userId = 'b2222222-2222-4222-8222-222222222222';
    mockFrom
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      })
      .mockReturnValueOnce({
        insert: () => ({
          select: () => ({
            single: async () => ({
              data: {
                id: userId,
                nickname: '카카오닉',
                avatar_path: 'https://img.example/a.png',
                locale: 'ko',
                timezone: 'Asia/Seoul',
                distance_unit: 'm',
              },
              error: null,
            }),
          }),
        }),
      });

    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: userId,
          user_metadata: {
            nickname: '카카오닉',
            avatar_url: 'https://img.example/a.png',
          },
        },
      },
      error: null,
    });

    await expect(ensureProfile(userId)).resolves.toMatchObject({
      id: userId,
      nickname: '카카오닉',
      avatar_path: 'https://img.example/a.png',
    });
  });
});
