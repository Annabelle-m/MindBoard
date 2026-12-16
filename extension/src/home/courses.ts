// Encart « Cours récemment consultés » de l'accueil (A-12, spec docs/specs/cours.md, CA-4).
import { relativeDay } from '../lib/article-row';
import { safeHref } from '../lib/board';
import { listRecentCourses, resumeLabel, type RecentCourse } from '../lib/courses';
import { $, el, link } from '../lib/dom';
import { generationLink } from '../lib/generate';
import { icon } from '../lib/icons';

/** Les titres viennent de l'IA et de pages non fiables : texte seulement. */
function card(course: RecentCourse): HTMLElement {
  const href = course.source && safeHref(course.source.url);
  const bar = el('div', 'progress-bar', el('span'));
  bar.style.setProperty('--progress', `${course.progress}%`);
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', `Progression de « ${course.title} »`);
  for (const [name, value] of [['min', 0], ['max', 100], ['now', course.progress]]) bar.setAttribute(`aria-value${name}`, String(value));
  const box = el('li', `course-card${course.progress === 100 ? ' done' : ''}`,
    el('div', 'course-head', el('span', 'section-icon', icon('bolt')),
      el('div', '', link(generationLink(course.id), 'course-title', course.title),
        el('p', 'muted', `${href ? `${new URL(href).hostname} • ` : ''}${relativeDay(course.viewed_at)}`))),
    el('div', 'course-progress', bar, el('strong', '', `${course.progress} %`)),
    link(generationLink(course.id), 'course-resume', resumeLabel(course.progress), icon('arrow')));
  box.dataset.id = String(course.id);
  return box;
}

export async function showRecentCourses(): Promise<void> {
  const courses = await listRecentCourses();
  $('courses').replaceChildren(...courses.map(card));
  $('courses-empty').hidden = courses.length > 0;
}
