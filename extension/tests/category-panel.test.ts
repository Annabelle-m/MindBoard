// @vitest-environment jsdom
// Encart de catégorie paginé (spec docs/specs/interface.md CA-21).
import { describe, expect, it } from 'vitest';
import type { Article } from '../src/lib/articles';
import { categoryPanel } from '../src/lib/category-panel';

const articles = Array.from({ length: 12 }, (_, i) => ({ id: i + 1 }) as Article);
const row = (article: Article) => Object.assign(document.createElement('li'), { textContent: String(article.id) });
const build = (list: Article[], pages = new Map<number | null, number>()) =>
  categoryPanel({ category: null, articles: list }, { heading: 'h2', row, onRenamed: async () => {}, paging: { size: 5, pages } });
const shown = (box: HTMLElement) => [...box.querySelectorAll('.article-list li')].map((li) => Number(li.textContent));

describe('CA-21 : 5 articles au plus par encart, puis des pages', () => {
  it('page 1, suivante, dernière ; la page choisie survit à un réaffichage', () => {
    const pages = new Map<number | null, number>();
    const box = build(articles, pages);
    const [previous, next] = [...box.querySelectorAll<HTMLButtonElement>('.pager button')] as [HTMLButtonElement, HTMLButtonElement];
    expect([shown(box), box.querySelector('.pager span')!.textContent, previous.disabled]).toEqual([[1, 2, 3, 4, 5], '1 / 3', true]);
    next.click();
    next.click();
    expect([shown(box), next.disabled]).toEqual([[11, 12], true]);
    expect(shown(build(articles, pages))).toEqual([11, 12]);
    expect(shown(build(articles.slice(0, 7), pages))).toEqual([6, 7]); // la dernière page s'est vidée
  });
  it('5 articles : pas de pagination', () => {
    expect(build(articles.slice(0, 5)).querySelector('.pager')).toBeNull();
  });
});
