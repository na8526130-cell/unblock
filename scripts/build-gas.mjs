import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const gasDir = path.join(root, 'gas');
const distIndex = path.join(distDir, 'index.html');

if (!fs.existsSync(distIndex)) {
  console.error('dist/index.html が見つかりません。先に npm run build を実行してください。');
  process.exit(1);
}

fs.mkdirSync(gasDir, { recursive: true });

let html = fs.readFileSync(distIndex, 'utf8');

// Inline built CSS files so styles match 100% identically inside GAS HtmlService
html = html.replace(
  /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](\/[^"']+)["'][^>]*>/gi,
  (match, href) => {
    if (/^https?:\/\//i.test(href)) return match;
    const filePath = path.join(distDir, href.replace(/^\//, ''));
    if (fs.existsSync(filePath)) {
      const css = fs.readFileSync(filePath, 'utf8');
      return `<style>${css}</style>`;
    }
    return match;
  },
);

// Rewrite local script src references when BACKEND_URL is provided via template,
// and inline the main entry module bundle for standalone HtmlService preview.
const safeInlineScript = (code) => code.replace(/<\/script>/gi, '<\\/script>');

html = html.replace(
  /<script\b([^>]*?)src=["'](\/assets\/[^"']+\.js)["']([^>]*)><\/script>/gi,
  (match, _before, src) => {
    const filePath = path.join(distDir, src.replace(/^\//, ''));
    if (fs.existsSync(filePath)) {
      const js = fs.readFileSync(filePath, 'utf8');
      return `<script type="module">${safeInlineScript(js)}</script>`;
    }
    return match;
  },
);

// Wrap with GAS BACKEND_URL seamless full-screen frame when BACKEND_URL is configured.
// When BACKEND_URL is NOT set, renders the exact inline-bundled kaito HTML directly.
const gasTemplate = `<? if (backendUrl) { ?>
<!doctype html>
<html lang="ja" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>kaito</title>
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #05070a;
      }
      iframe {
        display: block;
        width: 100%;
        height: 100%;
        border: 0;
      }
    </style>
  </head>
  <body>
    <iframe
      src="<?= backendUrl ?>"
      title="kaito"
      allow="autoplay; clipboard-read; clipboard-write; encrypted-media; fullscreen; microphone; camera; picture-in-picture"
      allowfullscreen
    ></iframe>
  </body>
</html>
<? } else { ?>
${html}
<? } ?>
`;

fs.writeFileSync(path.join(gasDir, 'index.html'), gasTemplate, 'utf8');
console.log('Generated gas/index.html successfully.');
