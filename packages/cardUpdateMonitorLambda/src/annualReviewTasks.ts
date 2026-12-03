import { annualReviewTaskDao } from '@server/dynamo/daos';
import { AnnualReviewTaskStatus } from '@utils/datatypes/AnnualReviewTask';

import { checkEcsTaskHealth } from './utils/ecs';

/**
 * Monitor Your Year in Cube tasks. They're only ever started from the admin dashboard, so this never starts
 * one; it only catches runs that died without recording it themselves (an out-of-memory kill).
 */
export async function monitorAnnualReviewTasks(): Promise<void> {
  console.log('Starting annual review task monitoring...');

  const mostRecentTask = await annualReviewTaskDao.getMostRecent();
  if (!mostRecentTask || mostRecentTask.status !== AnnualReviewTaskStatus.IN_PROGRESS) {
    console.log('No active annual review task found');
    return;
  }

  console.log(`Active annual review task found: ${mostRecentTask.id}, step: ${mostRecentTask.step}`);
  if (!mostRecentTask.taskArn) {
    console.log(`Annual review task ${mostRecentTask.id} has no ECS task yet`);
    return;
  }

  const clusterName = process.env.ECS_CLUSTER_NAME;
  if (!clusterName) {
    console.error('ECS_CLUSTER_NAME not configured, cannot check task health');
    return;
  }

  const health = await checkEcsTaskHealth(mostRecentTask.taskArn, clusterName);
  console.log(`Task health: running=${health.isRunning}, exited=${health.hasExited}, exitCode=${health.exitCode}`);

  if (health.hasExited) {
    if (health.exitCode === 0) {
      console.log(`Annual review task ${mostRecentTask.id} completed successfully`);
      await annualReviewTaskDao.markAsCompleted(mostRecentTask.id);
    } else {
      console.log(`Annual review task ${mostRecentTask.id} failed with exit code ${health.exitCode}`);
      await annualReviewTaskDao.markAsFailed(
        mostRecentTask.id,
        `${mostRecentTask.step}: Annual review job failed. Exit code: ${health.exitCode}`,
      );
    }
  } else if (health.isRunning) {
    console.log(`Annual review task ${mostRecentTask.id} is still running`);
  }
}
