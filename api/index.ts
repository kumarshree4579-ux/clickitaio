import app from '../packages/api/src/index';

export default function handler(
  req: import('node:http').IncomingMessage,
  res: import('node:http').ServerResponse,
) {
  return app(req, res);
}
