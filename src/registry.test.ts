import { describe, expect, it } from 'vitest';
import { parseRegistry, withColor, withFields } from './registry';

const REG = '{ "projects": [\n  { "id": "a", "repo": "me/a" },\n  { "repo": "me/data", "path": "projects/b.md", "name": "B" }\n] }\n';

describe('registry colours', () => {
  it('reads valid colours and ignores unknown ones', () => {
    const r = parseRegistry('[{"id":"a","repo":"me/a","color":"teal"},{"id":"b","repo":"me/b","color":"chartreuse"}]');
    expect(r.map((e) => e.color)).toEqual(['teal', undefined]);
  });

  it('sets a colour on one entry and keeps the rest and the file shape', () => {
    const out = withColor(REG, 'a', 'teal');
    const json = JSON.parse(out);
    expect(json.projects).toEqual([
      { id: 'a', repo: 'me/a', color: 'teal' },
      { repo: 'me/data', path: 'projects/b.md', name: 'B' },
    ]);
  });

  it('matches entries without an id by their derived id', () => {
    const out = withColor(REG, 'me/data/projects/b.md', 'purple');
    expect(JSON.parse(out).projects[1].color).toBe('purple');
    expect(parseRegistry(out)[1].color).toBe('purple');
  });

  it('removes the colour when set to none, and works for array files', () => {
    const arr = '[{"id":"a","repo":"me/a","color":"red"}]';
    expect(JSON.parse(withColor(arr, 'a', null))).toEqual([{ id: 'a', repo: 'me/a' }]);
  });

  it('pins and unpins, keeping the colour', () => {
    const pinned = withFields(withColor(REG, 'a', 'teal'), 'a', { pinned: true });
    expect(JSON.parse(pinned).projects[0]).toEqual({ id: 'a', repo: 'me/a', color: 'teal', pinned: true });
    expect(parseRegistry(pinned)[0].pinned).toBe(true);
    expect(parseRegistry(REG)[0].pinned).toBeUndefined();
    expect(JSON.parse(withFields(pinned, 'a', { pinned: false })).projects[0]).toEqual({ id: 'a', repo: 'me/a', color: 'teal' });
  });

  it('sets, tidies and clears a group', () => {
    const grouped = withFields(REG, 'a', { group: 'Work' });
    expect(JSON.parse(grouped).projects[0]).toEqual({ id: 'a', repo: 'me/a', group: 'Work' });
    expect(parseRegistry('[{"id":"a","repo":"me/a","group":"  Side   projects "},{"id":"b","repo":"me/b","group":5}]').map((e) => e.group)).toEqual(['Side projects', undefined]);
    expect(JSON.parse(withFields(grouped, 'a', { group: null })).projects[0]).toEqual({ id: 'a', repo: 'me/a' });
  });

  it('throws when the entry is gone', () => {
    expect(() => withColor(REG, 'zzz', 'red')).toThrow(/isn't in projects.json/);
  });
});
