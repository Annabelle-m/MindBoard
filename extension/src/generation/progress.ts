// Part lue d'un cours (A-11, spec docs/specs/cours.md, CA-5).
import { readingOf, saveReading } from '../lib/courses';

/** Une partie est lue quand sa fin est apparue à l'écran. */
export function trackProgress(generationId: number, sections: HTMLElement[]): void {
  const read = new Set<Element>();
  let sent = -1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = () => {
    const reading = readingOf(read.size, sections.length);
    if (reading <= sent) return;
    sent = reading;
    void saveReading(generationId, reading).catch(() => { sent = -1; }); // réessayé à la prochaine partie lue : la lecture ne s'arrête pas pour ça
  };

  const ends = sections.map((section) => {
    const end = document.createElement('span');
    end.className = 'section-end';
    end.setAttribute('aria-hidden', 'true');
    section.append(end);
    return end;
  });
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      read.add(target);
      observer.unobserve(target);
    }
    clearTimeout(timer);
    timer = setTimeout(send, 400); // un seul envoi pour un défilement rapide
  });
  for (const end of ends) observer.observe(end);
  send(); // la consultation compte dès l'ouverture, même sans défiler
}
