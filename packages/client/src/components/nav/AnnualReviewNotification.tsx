import React from 'react';

import { GiftIcon } from '@primer/octicons-react';
import classNames from 'classnames';

import Notification, { NotificationStatus } from '@utils/datatypes/Notification';

import Datetime from 'components/base/Datetime';

interface AnnualReviewNotificationProps {
  notification: Notification;
  // Compact styling for the navbar dropdown; the fuller layout is used on the notifications page.
  compact?: boolean;
}

// The yearly "your year in cube is ready" notification, set apart from the everyday ones.
const AnnualReviewNotification: React.FC<AnnualReviewNotificationProps> = ({ notification, compact }) => {
  const unread = notification.status === NotificationStatus.UNREAD;

  return (
    <a
      className="no-underline-hover hover:cursor-pointer"
      href={`/user/notification/${encodeURIComponent(notification.id)}`}
    >
      <div
        className={classNames(
          'flex items-center gap-3 border-l-4 border-button-primary px-2 transition-colors',
          compact ? 'py-3' : 'deck-preview pb-2 pt-3',
          unread ? 'bg-button-primary/15 hover:bg-button-primary/25' : 'hover:bg-bg-active',
        )}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-button-primary text-button-text">
          <GiftIcon size={16} />
        </span>
        <span className={classNames('text-sm', unread ? 'font-semibold text-text' : 'text-text-secondary')}>
          {!compact && unread && <span className="sr-only">Unread</span>}
          {notification.body}
          {!compact && (
            <>
              {' - '}
              <Datetime date={notification.date} />
            </>
          )}
        </span>
      </div>
    </a>
  );
};

export default AnnualReviewNotification;
