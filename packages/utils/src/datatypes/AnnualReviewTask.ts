import { BaseObject } from './BaseObject';

export enum AnnualReviewTaskStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

/** One run of the build_annual_review job, started from the admin dashboard. */
export interface AnnualReviewTask extends BaseObject {
  id: string;
  status: AnnualReviewTaskStatus;
  year: number; // The year being review
  timestamp: number; // Unix timestamp when the task was initiated
  step: string; // Current step of the job
  completedSteps: string[]; // Array of all completed steps in order
  stepTimestamps: Record<string, number>; // Map of step name to Unix timestamp when it started
  taskArn?: string; // ECS task ARN for monitoring task health
  errorMessage?: string; // Error message if status is FAILED
  startedAt?: number; // Unix timestamp when processing started
  completedAt?: number; // Unix timestamp when processing completed
  dateCreated: number;
  dateLastUpdated: number;
}

export interface NewAnnualReviewTask {
  status: AnnualReviewTaskStatus;
  year: number;
  step: string;
  errorMessage?: string;
}
