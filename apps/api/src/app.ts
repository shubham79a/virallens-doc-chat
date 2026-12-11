import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import authRouter from './routes/auth.js';
import { chatRouter, conversationsRouter } from './routes/chat.js';
import documentsRouter from './routes/documents.js';
import healthRouter from './routes/health.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/conversations', conversationsRouter);

  return app;
}
