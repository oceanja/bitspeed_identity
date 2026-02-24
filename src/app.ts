import express from 'express';
import identifyRouter from './routes/identify';

const app = express();

// Middleware
app.use(express.json());

// Health check
app.get('/', (_req, res) => {
    res.json({ status: 'ok', service: 'Bitespeed Identity Reconciliation API' });
});

// Routes
app.use('/identify', identifyRouter);

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

export default app;
