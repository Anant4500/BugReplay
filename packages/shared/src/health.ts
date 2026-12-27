import { z } from 'zod';

const serviceStatusSchema = z.enum(['up', 'down']);

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'unavailable']),
  checks: z.object({
    database: serviceStatusSchema,
    redis: serviceStatusSchema,
    storage: serviceStatusSchema,
  }),
});

export type ServiceStatus = z.infer<typeof serviceStatusSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
