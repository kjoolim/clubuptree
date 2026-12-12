import { inviteShareUrl } from '../shareUrl';

jest.mock('../../../lib/env', () => ({
  getMarketingSiteUrl: () => 'https://clubuptree.app',
}));

describe('inviteShareUrl (T-013)', () => {
  it('마케팅 /i/{code} URL을 만든다', () => {
    expect(inviteShareUrl('ab2cd3')).toBe('https://clubuptree.app/i/AB2CD3');
  });
});
