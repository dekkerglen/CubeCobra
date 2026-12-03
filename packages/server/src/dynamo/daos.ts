import { ArticleDynamoDao } from './dao/ArticleDynamoDao';
import { BlogDynamoDao } from './dao/BlogDynamoDao';
import { CardHistoryDynamoDao } from './dao/CardHistoryDynamoDao';
import { CardMetadataTaskDynamoDao } from './dao/CardMetadataTaskDynamoDao';
import { CardUpdateTaskDynamoDao } from './dao/CardUpdateTaskDynamoDao';
import { ChangelogDynamoDao } from './dao/ChangelogDynamoDao';
import { CollaboratorIndexDynamoDao } from './dao/CollaboratorIndexDynamoDao';
import { ComboDynamoDao } from './dao/ComboDynamoDao';
import { CommentDynamoDao } from './dao/CommentDynamoDao';
import { CrosswordPuzzleDynamoDao } from './dao/CrosswordPuzzleDynamoDao';
import { CrosswordSubmissionDynamoDao } from './dao/CrosswordSubmissionDynamoDao';
import { CrosswordUserStatsDynamoDao } from './dao/CrosswordUserStatsDynamoDao';
import { CubeDynamoDao } from './dao/CubeDynamoDao';
import { DailyP1P1DynamoDao } from './dao/DailyP1P1DynamoDao';
import { DraftDynamoDao } from './dao/DraftDynamoDao';
import { EpisodeDynamoDao } from './dao/EpisodeDynamoDao';
import { ExportTaskDynamoDao } from './dao/ExportTaskDynamoDao';
import { FeaturedQueueDynamoDao } from './dao/FeaturedQueueDynamoDao';
import { FeedDynamoDao } from './dao/FeedDynamoDao';
import { HostedImageDynamoDao } from './dao/HostedImageDynamoDao';
import { ManaMatrixCellStatsDynamoDao } from './dao/ManaMatrixCellStatsDynamoDao';
import { ManaMatrixPuzzleDynamoDao } from './dao/ManaMatrixPuzzleDynamoDao';
import { ManaMatrixSubmissionDynamoDao } from './dao/ManaMatrixSubmissionDynamoDao';
import { ManaMatrixUserStatsDynamoDao } from './dao/ManaMatrixUserStatsDynamoDao';
import { MigrationTaskDynamoDao } from './dao/MigrationTaskDynamoDao';
import { NoticeDynamoDao } from './dao/NoticeDynamoDao';
import { NotificationDynamoDao } from './dao/NotificationDynamoDao';
import { P1P1PackDynamoDao } from './dao/P1P1PackDynamoDao';
import { PackageDynamoDao } from './dao/PackageDynamoDao';
import { PasswordResetDynamoDao } from './dao/PasswordResetDynamoDao';
import { RetrainTaskDynamoDao } from './dao/RetrainTaskDynamoDao';
import { PatronDynamoDao } from './dao/PatronDynamoDao';
import { PodcastDynamoDao } from './dao/PodcastDynamoDao';
import { RecordDynamoDao } from './dao/RecordDynamoDao';
import { SiteActivityDynamoDao } from './dao/SiteActivityDynamoDao';
import { SynergyConnectPuzzleDynamoDao } from './dao/SynergyConnectPuzzleDynamoDao';
import { SynergyConnectSubmissionDynamoDao } from './dao/SynergyConnectSubmissionDynamoDao';
import { SynergyConnectUserStatsDynamoDao } from './dao/SynergyConnectUserStatsDynamoDao';
import { UserDynamoDao } from './dao/UserDynamoDao';
import { VideoDynamoDao } from './dao/VideoDynamoDao';
import { AnnualReviewDynamoDao } from './dao/AnnualReviewDynamoDao';
import { AnnualReviewTaskDynamoDao } from './dao/AnnualReviewTaskDynamoDao';
import documentClient from './documentClient';

const tableName = process.env.DYNAMO_TABLE;

if (!tableName) {
  throw new Error('DYNAMO_TABLE must be a defined environment variable');
}

// We have completed the data migration, so disable dual writes
export const userDao: UserDynamoDao = new UserDynamoDao(documentClient, tableName);
export const recordDao: RecordDynamoDao = new RecordDynamoDao(documentClient, tableName);
export const patronDao: PatronDynamoDao = new PatronDynamoDao(documentClient, tableName);
export const hostedImageDao: HostedImageDynamoDao = new HostedImageDynamoDao(documentClient, tableName);
export const passwordResetDao: PasswordResetDynamoDao = new PasswordResetDynamoDao(documentClient, tableName);
export const commentDao: CommentDynamoDao = new CommentDynamoDao(documentClient, userDao, tableName);
export const changelogDao: ChangelogDynamoDao = new ChangelogDynamoDao(documentClient, tableName);
export const articleDao: ArticleDynamoDao = new ArticleDynamoDao(documentClient, userDao, tableName);
export const videoDao: VideoDynamoDao = new VideoDynamoDao(documentClient, userDao, tableName);
export const podcastDao: PodcastDynamoDao = new PodcastDynamoDao(documentClient, userDao, tableName);
export const episodeDao: EpisodeDynamoDao = new EpisodeDynamoDao(documentClient, userDao, tableName);
export const cubeDao: CubeDynamoDao = new CubeDynamoDao(documentClient, userDao, tableName, changelogDao);
export const blogDao: BlogDynamoDao = new BlogDynamoDao(documentClient, changelogDao, cubeDao, userDao, tableName);
export const cardHistoryDao: CardHistoryDynamoDao = new CardHistoryDynamoDao(documentClient, tableName);
export const dailyP1P1Dao: DailyP1P1DynamoDao = new DailyP1P1DynamoDao(documentClient, tableName);
export const manaMatrixPuzzleDao: ManaMatrixPuzzleDynamoDao = new ManaMatrixPuzzleDynamoDao(documentClient, tableName);
export const manaMatrixSubmissionDao: ManaMatrixSubmissionDynamoDao = new ManaMatrixSubmissionDynamoDao(
  documentClient,
  tableName,
);
export const manaMatrixUserStatsDao: ManaMatrixUserStatsDynamoDao = new ManaMatrixUserStatsDynamoDao(
  documentClient,
  tableName,
);
export const manaMatrixCellStatsDao: ManaMatrixCellStatsDynamoDao = new ManaMatrixCellStatsDynamoDao(
  documentClient,
  tableName,
);
export const synergyConnectPuzzleDao: SynergyConnectPuzzleDynamoDao = new SynergyConnectPuzzleDynamoDao(
  documentClient,
  tableName,
);
export const synergyConnectSubmissionDao: SynergyConnectSubmissionDynamoDao = new SynergyConnectSubmissionDynamoDao(
  documentClient,
  tableName,
);
export const synergyConnectUserStatsDao: SynergyConnectUserStatsDynamoDao = new SynergyConnectUserStatsDynamoDao(
  documentClient,
  tableName,
);
export const crosswordPuzzleDao: CrosswordPuzzleDynamoDao = new CrosswordPuzzleDynamoDao(documentClient, tableName);
export const crosswordSubmissionDao: CrosswordSubmissionDynamoDao = new CrosswordSubmissionDynamoDao(
  documentClient,
  tableName,
);
export const crosswordUserStatsDao: CrosswordUserStatsDynamoDao = new CrosswordUserStatsDynamoDao(
  documentClient,
  tableName,
);
export const featuredQueueDao: FeaturedQueueDynamoDao = new FeaturedQueueDynamoDao(documentClient, tableName);
export const packageDao: PackageDynamoDao = new PackageDynamoDao(documentClient, userDao, tableName);
export const draftDao: DraftDynamoDao = new DraftDynamoDao(documentClient, cubeDao, userDao, tableName);
export const noticeDao: NoticeDynamoDao = new NoticeDynamoDao(documentClient, userDao, tableName);
export const p1p1PackDao: P1P1PackDynamoDao = new P1P1PackDynamoDao(documentClient, tableName);
export const notificationDao: NotificationDynamoDao = new NotificationDynamoDao(documentClient, tableName);
export const feedDao: FeedDynamoDao = new FeedDynamoDao(documentClient, blogDao, tableName);
export const cardUpdateTaskDao: CardUpdateTaskDynamoDao = new CardUpdateTaskDynamoDao(documentClient, tableName);
export const cardMetadataTaskDao: CardMetadataTaskDynamoDao = new CardMetadataTaskDynamoDao(documentClient, tableName);
export const exportTaskDao: ExportTaskDynamoDao = new ExportTaskDynamoDao(documentClient, tableName);
export const migrationTaskDao: MigrationTaskDynamoDao = new MigrationTaskDynamoDao(documentClient, tableName);
export const retrainTaskDao: RetrainTaskDynamoDao = new RetrainTaskDynamoDao(documentClient, tableName);
export const comboDao: ComboDynamoDao = new ComboDynamoDao(documentClient, tableName);
export const collaboratorIndexDao: CollaboratorIndexDynamoDao = new CollaboratorIndexDynamoDao(
  documentClient,
  tableName,
);
export const siteActivityDao: SiteActivityDynamoDao = new SiteActivityDynamoDao(documentClient, tableName);
export const annualReviewDao: AnnualReviewDynamoDao = new AnnualReviewDynamoDao(documentClient, tableName);
export const annualReviewTaskDao: AnnualReviewTaskDynamoDao = new AnnualReviewTaskDynamoDao(documentClient, tableName);
