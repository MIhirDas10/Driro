import { join } from 'node:path';
import { Router } from 'express';
import swaggerFolder from 'swagger-ui-dist/absolute-path.js';
import { COOKIE_NAME } from '../modules/auth/auth.service.js';
import { buildOpenApi } from './openapi.js';

const FILES = ['swagger-ui.css', 'swagger-ui-bundle.js', 'favicon-32x32.png'];

// Full addresses, so the page also works behind the website's own domain.
const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Driro API</title>
    <link rel="icon" href="/api/docs/favicon-32x32.png" />
    <link rel="stylesheet" href="/api/docs/swagger-ui.css" />
  </head>
  <body>
    <div id="docs"></div>
    <script src="/api/docs/swagger-ui-bundle.js"></script>
    <script src="/api/docs/start.js"></script>
  </body>
</html>
`;
const START = `SwaggerUIBundle({
  url: '/api/openapi.json',
  dom_id: '#docs',
  defaultModelsExpandDepth: -1,
  displayRequestDuration: true,
});
`;

export function docsRoutes(modules) {
  const router = Router();
  const openApi = buildOpenApi(modules, COOKIE_NAME);

  router.get('/openapi.json', (req, res) => {
    res.json(openApi);
  });
  router.get('/docs', (req, res) => {
    res.type('html').send(PAGE);
  });
  router.get('/docs/start.js', (req, res) => {
    res.type('js').send(START);
  });
  for (const file of FILES) {
    router.get(`/docs/${file}`, (req, res) => {
      res.set('Cache-Control', 'public, max-age=86400');
      res.sendFile(join(swaggerFolder(), file));
    });
  }
  return router;
}
