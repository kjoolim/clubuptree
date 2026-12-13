import { inviteShareUrl } from '../shareUrl';

const mockGetWebSiteUrl = jest.fn<string | null, []>();
const mockGetSiteUrl = jest.fn(() => 'https://app.example');

jest.mock('../../../lib/env', () => ({
  getWebSiteUrl: () => mockGetWebSiteUrl(),
  getSiteUrl: () => mockGetSiteUrl(),
}));

describe('inviteShareUrl (T-013)', () => {
  beforeEach(() => {
    mockGetWebSiteUrl.mockReset();
    mockGetSiteUrl.mockClear();
    mockGetSiteUrl.mockReturnValue('https://app.example');
  });

  it('소개 사이트가 있으면 /i/{code}를 만든다', () => {
    mockGetWebSiteUrl.mockReturnValue('https://web.example');
    expect(inviteShareUrl('ab2cd3')).toBe('https://web.example/i/AB2CD3');
  });

  it('소개 사이트가 없으면 웹앱 /invite/{code}로 폴백한다', () => {
    mockGetWebSiteUrl.mockReturnValue(null);
    expect(inviteShareUrl('ab2cd3')).toBe('https://app.example/invite/AB2CD3');
  });
});
