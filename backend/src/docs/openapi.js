import { z } from 'zod';
import { requireLogin } from '../middleware/auth.js';
import { operations } from './operations.js';

const error = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
    details: z.any().optional(),
    requestId: z.string().optional(),
  }),
});

const toSchema = (schema, io) => {
  const { $schema, ...rest } = z.toJSONSchema(schema, {
    io,
    unrepresentable: 'any',
    // "format: uuid" says enough. The long pattern next to it only adds noise.
    override: ({ jsonSchema }) => {
      if (jsonSchema.format) delete jsonSchema.pattern;
    },
  });
  return rest;
};
const json = (schema, example) => ({ 'application/json': { schema, example } });
const errorSchema = toSchema(error, 'output');

// Every route with its login rule, roles and validation, as Express runs them.
export function listRoutes(modules) {
  return modules.flatMap(({ path: base, router, needsLogin = false }) =>
    router.stack
      .filter((layer) => layer.route)
      .flatMap(({ route }) => {
        const handlers = route.stack.map((layer) => layer.handle);
        const path = `${base}${route.path === '/' ? '' : route.path}`;
        return Object.keys(route.methods).map((method) => ({
          method,
          path: path.replace(/:(\w+)/g, '{$1}'),
          needsLogin: needsLogin || handlers.includes(requireLogin),
          roles: handlers.find((handler) => handler.roles)?.roles,
          checks: Object.fromEntries(
            handlers
              .filter((handler) => handler.check)
              .map(({ check }) => [check.part, check.schema]),
          ),
        }));
      }),
  );
}

export const routeKey = ({ method, path }) => `${method.toUpperCase()} ${path}`;

function toParameters(schema, place) {
  if (!schema) return [];
  const { properties, required = [] } = toSchema(schema, 'input');
  return Object.entries(properties).map(([name, property]) => ({
    name,
    in: place,
    required: required.includes(name),
    schema: property,
  }));
}

function toResponses(route, { responses, errors = {} }) {
  const described = {};
  for (const [status, body] of Object.entries(responses)) {
    described[status] = { description: 'Success' };
    if (typeof body === 'string') described[status].content = { [body]: {} };
    else if (body) described[status].content = json(toSchema(body, 'output'));
  }

  const common = {};
  if (Object.keys(route.checks).length > 0) {
    common[400] = 'INVALID_INPUT: `fields` explains what to correct.';
  }
  if (route.needsLogin) common[401] = 'UNAUTHENTICATED: nobody is logged in.';
  if (route.roles) common[403] = 'FORBIDDEN: another role is needed.';
  if (route.checks.params) {
    common[404] = 'NOT_FOUND: it does not exist, or this user may not see it.';
  }
  for (const [status, description] of Object.entries({ ...common, ...errors })) {
    described[status] = { description, content: json(errorSchema) };
  }
  return described;
}

function toOperation(route) {
  const operation = operations[routeKey(route)];
  if (!operation) throw new Error(`${routeKey(route)} has no documentation.`);
  const { body, params, query } = route.checks;
  const access = route.roles
    ? `**For:** ${route.roles.join(', ')}`
    : `**For:** ${route.needsLogin ? 'everyone who is logged in' : 'everyone, no login needed'}`;

  return {
    tags: [operation.tag],
    summary: operation.summary,
    description: [access, operation.description].filter(Boolean).join('\n\n'),
    security: route.needsLogin ? [{ session: [] }] : [],
    parameters: [...toParameters(params, 'path'), ...toParameters(query, 'query')],
    requestBody: body && {
      required: true,
      content: json(toSchema(body, 'input'), operation.example),
    },
    responses: toResponses(route, operation),
  };
}

export function buildOpenApi(modules, cookieName) {
  const paths = {};
  for (const route of listRoutes(modules)) {
    paths[route.path] = { ...paths[route.path], [route.method]: toOperation(route) };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Driro API',
      version: '1.0.0',
      description: [
        'Appointments, live queue and lab reports for a multi-branch healthcare center.',
        'To try a request, first run **Log in** with a demo account from the README. All people and medical data are fictional.',
        'Errors always look like `{ "error": { "code", "message" } }`. The message can be shown to the user. Times are in UTC and dates are calendar days in Dhaka.',
      ].join('\n\n'),
    },
    servers: [{ url: '/' }],
    components: {
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: cookieName } },
    },
    paths,
  };
}
