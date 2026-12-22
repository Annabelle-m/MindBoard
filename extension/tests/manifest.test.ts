// Tests du manifest et du build (B-01) : un seul manifest pour Chrome et Firefox, permissions minimales,
// aucun code distant ni secret. Le build est relancé avant les tests.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
let manifest: any;

beforeAll(() => {
  execFileSync(process.execPath, [join(root, 'scripts/build.mjs')], { cwd: root });
  manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
});

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );

describe('Manifest', () => {
  it('CA-1 : Manifest V3, arrière-plan pour Chrome et Firefox, identifiant Gecko', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.background.service_worker).toBe('background.js');
    expect(manifest.background.scripts).toEqual(['background.js']);
    expect(manifest.browser_specific_settings.gecko.id).toMatch(/^[\w.-]+@[\w.-]+$/);
    expect(existsSync(join(dist, 'background.js'))).toBe(true);
  });

  it('Publication Firefox : Android accepté, données transmises déclarées (consentement intégré de Firefox 140, Android 142)', () => {
    const { gecko, gecko_android } = manifest.browser_specific_settings;
    expect(gecko.strict_min_version).toBe('140.0');
    expect(gecko_android).toEqual({ strict_min_version: '142.0' });
    // Compte et clé d'IA, nom et email, adresses des pages enregistrées, texte extrait des pages.
    expect(gecko.data_collection_permissions).toEqual({
      required: ['authenticationInfo', 'personallyIdentifyingInfo', 'browsingActivity', 'websiteContent'],
    });
  });

  it('CA-2 : popup, whiteboard et options sont déclarés et présents avec leur script', () => {
    expect(manifest.action.default_popup).toBe('popup.html');
    expect(manifest.options_ui.page).toBe('options.html');
    for (const page of ['popup', 'home', 'library', 'whiteboard', 'options', 'profile', 'generation', 'admin', 'login']) {
      const html = readFileSync(join(dist, `${page}.html`), 'utf8');
      expect(html).toContain(`<script type="module" src="${page}.js"></script>`);
      expect(existsSync(join(dist, `${page}.js`))).toBe(true);
    }
  });

  it("CA-3 : permissions minimales, accès réseau limité à l'API par défaut", () => {
    expect([...manifest.permissions].sort()).toEqual(['activeTab', 'declarativeNetRequestWithHostAccess', 'scripting', 'storage']); // whiteboard CA-18
    expect(manifest.host_permissions).toEqual(['https://mindboard-api.vercel.app/*', 'http://localhost/*']);
    expect(manifest.content_scripts).toBeUndefined();
    // Une autre URL d'API n'est autorisée qu'à la demande, depuis la page d'options.
    expect([...manifest.optional_host_permissions].sort()).toEqual(['http://*/*', 'https://*/*']);
  });

  it("Icônes : logo MindBoard en 16, 32, 48 et 128 px, favicon sur chaque page", () => {
    for (const size of ['16', '32', '48', '128']) {
      expect(manifest.icons[size]).toBe(`icons/icon-${size}.png`);
      const png = readFileSync(join(dist, manifest.icons[size]));
      // En-tête PNG puis largeur et hauteur (IHDR) égales à la taille annoncée.
      expect(png.subarray(1, 4).toString()).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(Number(size));
      expect(png.readUInt32BE(20)).toBe(Number(size));
    }
    expect(manifest.action.default_icon).toEqual({ '16': 'icons/icon-16.png', '32': 'icons/icon-32.png' });
    for (const file of files(dist).filter((f) => f.endsWith('.html'))) {
      expect(readFileSync(file, 'utf8'), file).toContain('<link rel="icon" type="image/png" sizes="32x32" href="icons/icon-32.png">');
    }
  });

  it('CA-8 : aucun code distant', () => {
    // Seul ajout à la politique par défaut : WebAssembly, pour le bac à sable des exercices (cours CA-19). Jamais unsafe-eval
    expect(manifest.content_security_policy).toEqual({ extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" });
    for (const file of ['sandbox.js', 'quickjs.wasm', 'sqlite.wasm']) expect(existsSync(join(dist, file))).toBe(true);
    for (const file of files(dist).filter((f) => f.endsWith('.html'))) {
      const html = readFileSync(file, 'utf8');
      expect(html).not.toMatch(/<script[^>]+src=["']?(https?:)?\/\//i);
      expect(html).not.toMatch(/<link[^>]+href=["']?(https?:)?\/\//i);
      expect(html).not.toMatch(/<script>(?!<\/script>)/i); // pas de script en ligne (interdit en MV3)
    }
  });

  it('CA-8 : aucun secret dans le build', () => {
    const secretPatterns = [/gsk_[A-Za-z0-9]{20,}/, /AIza[0-9A-Za-z_-]{30,}/, /sk-[A-Za-z0-9]{20,}/, /JWT_SECRET/, /POSTGRES_PASSWORD/, /eyJ[A-Za-z0-9_-]{10,}\.eyJ/];
    for (const file of files(dist)) {
      const text = readFileSync(file, 'utf8');
      for (const p of secretPatterns) expect(text, `${file} ~ ${p}`).not.toMatch(p);
    }
  });
});
