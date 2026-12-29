import { describe, expect, it } from 'vitest';
import { quad, resolve } from '../src/screens';

const go = (q: string) => resolve(q, 'localhost', 'http://localhost:5188');
describe('address line of the computer and the television', () => {
  it('turns video links into the player', () => {
    for (const q of ['https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=5s', 'youtu.be/aqz-KE-bpKQ', 'https://youtube.com/live/aqz-KE-bpKQ?si=x', 'https://m.youtube.com/shorts/aqz-KE-bpKQ']) expect(go(q).src).toContain('/embed/aqz-KE-bpKQ?');
    expect(go('youtube.com').note).toBe(true); expect(go('https://www.youtube.com/playlist?list=PLabcdef123').src).toContain('videoseries');
  });
  it('knows Twitch channels and recordings', () => { expect(go('twitch.tv/twitch').src).toContain('channel=twitch&parent=localhost'); expect(go('https://www.twitch.tv/videos/12345').src).toContain('video=12345'); });
  it('searches for words and opens pages', () => { expect(go('nova gorica').src).toBe('https://www.bing.com/search?q=nova%20gorica'); expect(go('google.com').src).toContain('igu=1'); expect(go('sl.wikipedia.org').src).toBe('https://sl.wikipedia.org/'); expect(go('http://example.com/a').src).toBe('https://example.com/a'); });
  it('never loads anything but web pages', () => { for (const q of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/']) expect(go(q).src).toContain('https://www.bing.com/search?q='); });
});
it('lays a page over the corners of a screen', () => {
  const p = [[100, 80], [420, 60], [440, 300], [90, 260]], m = quad(p, 1280, 720), at = (x: number, y: number) => { const w = m[3] * x + m[7] * y + m[15]; return [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w]; };
  [[0, 0], [1280, 0], [1280, 720], [0, 720]].forEach(([x, y], i) => { const q = at(x, y); expect(q[0]).toBeCloseTo(p[i][0], 3); expect(q[1]).toBeCloseTo(p[i][1], 3); });
});
