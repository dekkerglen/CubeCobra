import { AD_DEVICES, AD_SDK_STATES, AdTelemetryBeacon } from '@utils/datatypes/AdTelemetry';
import rateLimit from 'express-rate-limit';
import Joi from 'joi';
import adTelemetry from 'serverutils/adTelemetry';
import { ipKey } from 'serverutils/rateLimiters';

import { Request, Response } from '../../../types/express';

const count = Joi.number().min(0).max(100_000).required();
// Added after launch; tabs still running an older bundle don't send it.
const laterCount = Joi.number().min(0).max(100_000).default(0);
const cpmSum = Joi.number().min(0).max(1_000_000).required();
const placement = Joi.string()
  .pattern(/^[\w-]{1,64}$/)
  .required();

const PlacementSchema = Joi.object({
  placement,
  requests: count,
  refreshRequests: count,
  filled: count,
  unfilled: count,
  blocked: count,
  timedOut: count,
  errored: count,
  skipped: count,
  cancelled: count,
  late: count,
  unpricedFilled: laterCount,
  cpmSum,
  refreshFilled: count,
  refreshUnpriced: laterCount,
  refreshCpmSum: cpmSum,
  hashedFilled: count,
  hashedUnpriced: laterCount,
  hashedCpmSum: cpmSum,
});

const SizeSchema = Joi.object({
  placement,
  size: Joi.string()
    .pattern(/^\d{1,4}x\d{1,4}$/)
    .required(),
  filled: count,
  unpricedFilled: laterCount,
  cpmSum,
});

const BeaconSchema = Joi.object({
  rate: Joi.number().greater(0).max(1).required(),
  seq: Joi.number().integer().min(0).max(1000).required(),
  page: Joi.string()
    .pattern(/^\w{1,64}$/)
    .required(),
  device: Joi.string()
    .valid(...AD_DEVICES)
    .required(),
  sdk: Joi.string()
    .valid(...AD_SDK_STATES)
    .required(),
  geo: Joi.string()
    .pattern(/^[A-Z]{2}$/)
    .optional(),
  placements: Joi.array().items(PlacementSchema).max(50).required(),
  sizes: Joi.array().items(SizeSchema).max(100).required(),
});

// Every outcome answers 204, including a malformed beacon: these are fire-and-forget, and 4xx
// responses count against the instance in Elastic Beanstalk's health checks.
export const adTelemetryHandler = (req: Request, res: Response) => {
  const { error, value } = BeaconSchema.validate(req.body, { stripUnknown: true });
  // The request logger records bodies; the beacon is in the telemetry log already.
  req.body = undefined;
  if (!error) {
    adTelemetry.report(value as AdTelemetryBeacon);
  }
  return res.status(204).end();
};

// A page sends a beacon when it's hidden and every few minutes, so this only trips on abuse or
// many sampled visitors behind one address.
const beaconLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: ipKey,
  handler: (_req, res) => {
    res.status(204).end();
  },
});

export const routes = [
  {
    path: '/',
    method: 'post',
    handler: [beaconLimiter, adTelemetryHandler],
  },
];
