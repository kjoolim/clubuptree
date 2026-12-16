import {
  createRosterLink,
  listRosterMembers,
  listClubMemberPrivateFields,
  previewRosterClaim,
  claimRosterMember,
  getMemberPrivate,
  updateMemberPrivate,
} from '../api';

const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

describe('T-019a roster api', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
  });

  it('listRosterMembers는 명부 회원 배열을 검증한다', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          user_id: 'e5555555-5555-4555-8555-555555555555',
          name: '권명부',
          birth_year: 1962,
          gender: 'male',
          joined_year: 2010,
        },
      ],
      error: null,
    });
    await expect(
      listRosterMembers('c1111111-1111-4111-8111-111111111111'),
    ).resolves.toEqual([
      {
        user_id: 'e5555555-5555-4555-8555-555555555555',
        name: '권명부',
        birth_year: 1962,
        gender: 'male',
        joined_year: 2010,
      },
    ]);
    expect(mockRpc).toHaveBeenCalledWith('list_roster_members', {
      p_club_id: 'c1111111-1111-4111-8111-111111111111',
    });
  });

  it('createRosterLink는 id·url을 검증한다', async () => {
    mockRpc.mockResolvedValue({
      data: {
        id: 'f6666666-6666-4666-8666-666666666666',
        url: '/roster/claim/abc',
      },
      error: null,
    });
    await expect(
      createRosterLink('c1111111-1111-4111-8111-111111111111', 'e5555555-5555-4555-8555-555555555555'),
    ).resolves.toEqual({
      id: 'f6666666-6666-4666-8666-666666666666',
      url: '/roster/claim/abc',
    });
  });

  it('previewRosterClaim은 클럽·이름을 파싱한다', async () => {
    mockRpc.mockResolvedValue({
      data: {
        club_id: 'c1111111-1111-4111-8111-111111111111',
        club_name: '굿샷',
        member_name: '권명부',
        expires_at: '2099-01-01T00:00:00+00:00',
      },
      error: null,
    });
    await expect(previewRosterClaim('tok')).resolves.toMatchObject({
      club_name: '굿샷',
      member_name: '권명부',
    });
  });

  it('claimRosterMember는 merged를 검증한다', async () => {
    mockRpc.mockResolvedValue({
      data: { club_id: 'c1111111-1111-4111-8111-111111111111', merged: true },
      error: null,
    });
    await expect(claimRosterMember('tok')).resolves.toEqual({
      club_id: 'c1111111-1111-4111-8111-111111111111',
      merged: true,
    });
  });

  it('getMemberPrivate는 행이 없으면 빈 tags를 준다', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    const eqUser = jest.fn(() => ({ maybeSingle }));
    const eqClub = jest.fn(() => ({ eq: eqUser }));
    const select = jest.fn(() => ({ eq: eqClub }));
    mockFrom.mockReturnValue({ select });
    await expect(
      getMemberPrivate('c1111111-1111-4111-8111-111111111111', 'e5555555-5555-4555-8555-555555555555'),
    ).resolves.toEqual({ tags: [] });
    expect(mockFrom).toHaveBeenCalledWith('member_private');
  });

  it('listClubMemberPrivateFields는 클럽 개인 항목 배열을 검증한다', async () => {
    const eqClub = jest.fn().mockResolvedValue({
      data: [
        {
          user_id: 'e5555555-5555-4555-8555-555555555555',
          birth_year: 1962,
          gender: 'male',
          joined_year: 2010,
        },
      ],
      error: null,
    });
    const select = jest.fn(() => ({ eq: eqClub }));
    mockFrom.mockReturnValue({ select });
    await expect(
      listClubMemberPrivateFields('c1111111-1111-4111-8111-111111111111'),
    ).resolves.toEqual([
      {
        user_id: 'e5555555-5555-4555-8555-555555555555',
        birth_year: 1962,
        gender: 'male',
        joined_year: 2010,
      },
    ]);
    expect(mockFrom).toHaveBeenCalledWith('member_private');
    expect(select).toHaveBeenCalledWith('user_id, birth_year, gender, joined_year');
  });

  it('updateMemberPrivate는 patch를 RPC로 보낸다', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await updateMemberPrivate(
      'c1111111-1111-4111-8111-111111111111',
      'e5555555-5555-4555-8555-555555555555',
      { gender: 'female', tags: ['신입'] },
    );
    expect(mockRpc).toHaveBeenCalledWith('update_member_private', {
      p_club_id: 'c1111111-1111-4111-8111-111111111111',
      p_user_id: 'e5555555-5555-4555-8555-555555555555',
      p_patch: { gender: 'female', tags: ['신입'] },
    });
  });
});
