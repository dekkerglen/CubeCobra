import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import AnnualReview from '@utils/datatypes/AnnualReview';

import { BaseDynamoDao } from './BaseDynamoDao';

/**
 * One row per user per year, all in the user's partition sorted by year, so the archive is a
 * single query. Rows are written in bulk by the yearly build_annual_review job.
 */
export class AnnualReviewDynamoDao extends BaseDynamoDao<AnnualReview, AnnualReview> {
  constructor(dynamoClient: DynamoDBDocumentClient, tableName: string) {
    super(dynamoClient, tableName);
  }

  protected itemType(): string {
    return 'ANNUAL_REVIEW';
  }

  protected partitionKey(item: AnnualReview): string {
    return this.typedKey(item.owner);
  }

  protected sortKey(item: AnnualReview): string {
    return this.yearKey(item.year);
  }

  private yearKey(year: number): string {
    return `YEAR#${year}`;
  }

  protected dehydrateItem(item: AnnualReview): AnnualReview {
    return { ...item };
  }

  protected hydrateItem(item: AnnualReview): AnnualReview {
    return item;
  }

  protected async hydrateItems(items: AnnualReview[]): Promise<AnnualReview[]> {
    return items.map((item) => this.hydrateItem(item));
  }

  public async getByOwnerAndYear(owner: string, year: number): Promise<AnnualReview | undefined> {
    return this.get({
      PK: this.typedKey(owner),
      SK: this.yearKey(year),
    });
  }

  /** The years a user has a AnnualReview for, newest first. */
  public async getYearsForOwner(owner: string): Promise<number[]> {
    const years: number[] = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await this.dynamoClient.send(
        new QueryCommand(
          this.buildQueryParams(
            {
              TableName: this.tableName,
              KeyConditionExpression: 'PK = :pk AND begins_with(SK, :year)',
              ExpressionAttributeValues: { ':pk': this.typedKey(owner), ':year': 'YEAR#' },
              ProjectionExpression: 'SK',
              ScanIndexForward: false,
            },
            lastKey,
          ),
        ),
      );
      for (const item of result.Items ?? []) {
        const year = Number(String(item.SK).slice('YEAR#'.length));
        if (Number.isInteger(year)) years.push(year);
      }
      lastKey = result.LastEvaluatedKey;
    } while (lastKey);
    return years;
  }
}
