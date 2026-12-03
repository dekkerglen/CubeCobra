import { DynamoDBDocumentClient, QueryCommandInput } from '@aws-sdk/lib-dynamodb';
import { AnnualReviewTask, AnnualReviewTaskStatus, NewAnnualReviewTask } from '@utils/datatypes/AnnualReviewTask';
import { v4 as uuidv4 } from 'uuid';

import { BaseDynamoDao } from './BaseDynamoDao';

export class AnnualReviewTaskDynamoDao extends BaseDynamoDao<AnnualReviewTask, AnnualReviewTask> {
  constructor(dynamoClient: DynamoDBDocumentClient, tableName: string) {
    super(dynamoClient, tableName);
  }

  protected itemType(): string {
    return 'ANNUAL_REVIEW_TASK';
  }

  /**
   * Gets the partition key for a AnnualReview task.
   */
  protected partitionKey(item: AnnualReviewTask): string {
    return this.typedKey(item.id);
  }

  /**
   * Gets the GSI keys for the AnnualReview task.
   * GSI1: List all tasks in timestamp order (static PK)
   */
  protected GSIKeys(item: AnnualReviewTask): {
    GSI1PK: string | undefined;
    GSI1SK: string | undefined;
    GSI2PK: string | undefined;
    GSI2SK: string | undefined;
    GSI3PK: string | undefined;
    GSI3SK: string | undefined;
    GSI4PK: string | undefined;
    GSI4SK: string | undefined;
  } {
    return {
      GSI1PK: `${this.itemType()}#ALL`,
      GSI1SK: `TIMESTAMP#${item.timestamp}`,
      GSI2PK: undefined,
      GSI2SK: undefined,
      GSI3PK: undefined,
      GSI3SK: undefined,
      GSI4PK: undefined,
      GSI4SK: undefined,
    };
  }

  /**
   * Dehydrates a AnnualReviewTask (no-op since AnnualReviewTask is already flat).
   */
  protected dehydrateItem(item: AnnualReviewTask): AnnualReviewTask {
    return {
      id: item.id,
      status: item.status,
      year: item.year,
      timestamp: item.timestamp,
      step: item.step,
      completedSteps: item.completedSteps || [],
      stepTimestamps: item.stepTimestamps || {},
      taskArn: item.taskArn,
      errorMessage: item.errorMessage,
      startedAt: item.startedAt,
      completedAt: item.completedAt,
      dateCreated: item.dateCreated,
      dateLastUpdated: item.dateLastUpdated,
    };
  }

  /**
   * Hydrates a single AnnualReviewTask (no-op since no external references).
   */
  protected async hydrateItem(item: AnnualReviewTask): Promise<AnnualReviewTask> {
    return item;
  }

  /**
   * Hydrates multiple AnnualReviewTasks (no-op since no external references).
   */
  protected async hydrateItems(items: AnnualReviewTask[]): Promise<AnnualReviewTask[]> {
    return items;
  }

  /**
   * Gets a AnnualReview task by ID.
   */
  public async getById(id: string): Promise<AnnualReviewTask | undefined> {
    return this.get({
      PK: this.typedKey(id),
      SK: this.itemType(),
    });
  }

  /**
   * Creates a new AnnualReview task.
   */
  public async create(newTask: NewAnnualReviewTask): Promise<AnnualReviewTask> {
    const now = Date.now();
    const task: AnnualReviewTask = {
      id: uuidv4(),
      status: newTask.status,
      year: newTask.year,
      timestamp: now,
      step: newTask.step,
      completedSteps: [],
      stepTimestamps: { [newTask.step]: now },
      errorMessage: newTask.errorMessage,
      startedAt: newTask.status === AnnualReviewTaskStatus.IN_PROGRESS ? now : undefined,
      dateCreated: now,
      dateLastUpdated: now,
    };

    await this.put(task);
    return task;
  }

  /**
   * Marks a task as started.
   */
  public async markAsStarted(id: string): Promise<AnnualReviewTask | undefined> {
    const task = await this.getById(id);
    if (!task) return undefined;

    task.status = AnnualReviewTaskStatus.IN_PROGRESS;
    task.startedAt = Date.now();
    task.dateLastUpdated = Date.now();
    await this.update(task);
    return task;
  }

  /**
   * Marks a task as completed.
   */
  public async markAsCompleted(id: string): Promise<AnnualReviewTask | undefined> {
    const task = await this.getById(id);
    if (!task) return undefined;

    // Move current step to completed steps if it exists and isn't already there
    if (task.step && !task.completedSteps.includes(task.step)) {
      task.completedSteps.push(task.step);
    }

    task.status = AnnualReviewTaskStatus.COMPLETED;
    task.completedAt = Date.now();
    task.dateLastUpdated = Date.now();
    await this.update(task);
    return task;
  }

  /**
   * Marks a task as failed.
   */
  public async markAsFailed(id: string, errorMessage: string): Promise<AnnualReviewTask | undefined> {
    const task = await this.getById(id);
    if (!task) return undefined;

    task.status = AnnualReviewTaskStatus.FAILED;
    task.errorMessage = errorMessage;
    task.completedAt = Date.now();
    task.dateLastUpdated = Date.now();
    await this.update(task);
    return task;
  }

  /**
   * Updates the step of a task.
   */
  public async updateStep(id: string, step: string): Promise<AnnualReviewTask | undefined> {
    const task = await this.getById(id);
    if (!task) return undefined;

    // If this is a new step, add old step to completed steps
    if (task.step && task.step !== step && !task.completedSteps.includes(task.step)) {
      task.completedSteps.push(task.step);
    }

    task.step = step;
    task.stepTimestamps[step] = Date.now();
    task.dateLastUpdated = Date.now();
    await this.update(task);
    return task;
  }

  /**
   * Gets the most recent task.
   */
  public async getMostRecent(): Promise<AnnualReviewTask | undefined> {
    const input: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: {
        ':pk': `${this.itemType()}#ALL`,
      },
      ScanIndexForward: false, // descending order
      Limit: 1,
    };

    const result = await this.query(input);
    return result.items.length > 0 ? result.items[0] : undefined;
  }

  /**
   * Gets the most recent successful task.
   */
  public async getMostRecentSuccessful(): Promise<AnnualReviewTask | undefined> {
    const input: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: {
        ':pk': `${this.itemType()}#ALL`,
      },
      ScanIndexForward: false, // descending order
      Limit: 50, // Look at last 50 tasks to find the most recent successful one
    };

    const result = await this.query(input);
    return result.items.find((task) => task.status === AnnualReviewTaskStatus.COMPLETED);
  }

  /**
   * Lists all tasks, ordered by timestamp.
   */
  public async listAll(limit?: number): Promise<{ items: AnnualReviewTask[]; lastKey?: any }> {
    const input: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: {
        ':pk': `${this.itemType()}#ALL`,
      },
      ScanIndexForward: false, // descending order
      Limit: limit,
    };

    return this.query(input);
  }
}
