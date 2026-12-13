import type { IMessage } from '@rocket.chat/core-typings';
import { Button } from '@rocket.chat/fuselage';
import { useUserId, useMethod, useToastMessageDispatch } from '@rocket.chat/ui-contexts';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { memo, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import ImportantMessageReadInfo from './ImportantMessageReadInfo';

type ImportantMessageReadButtonProps = {
	message: IMessage;
};

const ImportantMessageReadButton = ({ message }: ImportantMessageReadButtonProps): ReactElement | null => {
	const userId = useUserId();
	const toggleImportantMessageRead = useMethod('toggleImportantMessageRead');
	const dispatchToastMessage = useToastMessageDispatch();
	const queryClient = useQueryClient();
	const { t } = useTranslation();

	const serverIsRead = message.importantReadBy?.includes(userId || '') ?? false;
	const [isRead, setIsRead] = useState(serverIsRead);
	const [pending, setPending] = useState(false);
	const pendingRef = useRef(false);
	const isAuthor = message.u?._id === userId;

	useEffect(() => {
		setIsRead(serverIsRead);
	}, [serverIsRead]);

	if (!message.isImportant || !userId) {
		return null;
	}

	const handleToggle = async () => {
		if (pendingRef.current) return;
		pendingRef.current = true;
		setPending(true);
		const newState = !isRead;
		setIsRead(newState);

		try {
			const actualState = await toggleImportantMessageRead(message._id);
			setIsRead(actualState);
			void queryClient.refetchQueries({
				queryKey: ['important-message-readers', message._id],
				type: 'active',
			});
		} catch (error) {
			setIsRead(!newState);
			dispatchToastMessage({
				type: 'error',
				message: error,
			});
		} finally {
			pendingRef.current = false;
			setPending(false);
		}
	};

	return (
		<>
			{!isAuthor && (
				<Button
					size='small'
					icon='check'
					disabled={pending}
					onClick={handleToggle}
					aria-pressed={isRead}
					data-important-message-button
					data-important-message-controls
					data-important-message-id={message._id}
				>
					{isRead ? t('Important_message_read') : t('Important_message_mark_as_read')}
				</Button>
			)}
			<ImportantMessageReadInfo message={message} />
		</>
	);
};

export default memo(ImportantMessageReadButton);
