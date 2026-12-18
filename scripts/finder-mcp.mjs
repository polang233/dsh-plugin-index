import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { finderServer } from './finder-server.mjs';

serveStdio(() => finderServer());
