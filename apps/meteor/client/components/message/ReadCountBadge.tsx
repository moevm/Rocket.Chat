import type { IMessage, IRoom } from '@rocket.chat/core-typings';
import { AnimatedVisibility, Box, Icon, PositionAnimated, Tooltip } from '@rocket.chat/fuselage';
import { useEndpoint, useUserId } from '@rocket.chat/ui-contexts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ReadCountTooltip } from './ReadCountTooltip';
import { RoomContext } from '../../views/room/contexts/RoomContext';

type ReadCountBadgeProps = {
	messageId: IMessage['_id'];
	roomId: IRoom['_id'];
	senderId: IMessage['u']['_id'];
	isTemp?: IMessage['temp'];
};

type GetMessageReadCounts = (params: { roomId: IRoom['_id']; messageIds: IMessage['_id'][] }) => Promise<{ readCounts: Record<IMessage['_id'], number> }>;
type PendingReadCount = {
	resolve: (data: { readCount: number; success: true }) => void;
	reject: (error: unknown) => void;
};
type PendingReadCountBatch = {
	getMessageReadCounts: GetMessageReadCounts;
	requests: Map<IMessage['_id'], PendingReadCount[]>;
};

const pendingReadCountBatches = new Map<IRoom['_id'], PendingReadCountBatch>();
const pendingReadCountRefreshes = new Map<IRoom['_id'], ReturnType<typeof setTimeout>>();

const scheduleReadCountRefresh = (
	roomId: IRoom['_id'],
	getMessageReadCounts: GetMessageReadCounts,
	queryClient: ReturnType<typeof useQueryClient>,
): void => {
	if (pendingReadCountRefreshes.has(roomId)) {
		return;
	}

	pendingReadCountRefreshes.set(
		roomId,
		setTimeout(() => {
			pendingReadCountRefreshes.delete(roomId);

			const messageIds = queryClient
				.getQueryCache()
				.findAll({ queryKey: ['read-count', roomId], type: 'active' })
				.map(({ queryKey }) => queryKey[2])
				.filter((messageId): messageId is IMessage['_id'] => typeof messageId === 'string');
			const chunks: IMessage['_id'][][] = [];
			for (let index = 0; index < messageIds.length; index += 100) {
				chunks.push(messageIds.slice(index, index + 100));
			}

			void Promise.all(
				chunks.map(async (messageIds) => {
					const { readCounts } = await getMessageReadCounts({ roomId, messageIds });
					for (const messageId of messageIds) {
						queryClient.setQueryData(['read-count', roomId, messageId], {
							readCount: readCounts[messageId] ?? 0,
							success: true,
						});
					}
				}),
			).catch(() => undefined);
		}, 0),
	);
};

const flushReadCountBatch = async (roomId: IRoom['_id']): Promise<void> => {
	const batch = pendingReadCountBatches.get(roomId);
	if (!batch) {
		return;
	}
	pendingReadCountBatches.delete(roomId);

	const messageIds = [...batch.requests.keys()];
	const chunks: IMessage['_id'][][] = [];
	for (let index = 0; index < messageIds.length; index += 100) {
		chunks.push(messageIds.slice(index, index + 100));
	}

	try {
		const results = await Promise.all(chunks.map((ids) => batch.getMessageReadCounts({ roomId, messageIds: ids })));
		const readCounts: Record<IMessage['_id'], number> = {};
		for (const result of results) {
			Object.assign(readCounts, result.readCounts);
		}

		for (const [messageId, requests] of batch.requests) {
			for (const { resolve } of requests) {
				resolve({ readCount: readCounts[messageId] ?? 0, success: true });
			}
		}
	} catch (error) {
		for (const requests of batch.requests.values()) {
			for (const { reject } of requests) {
				reject(error);
			}
		}
	}
};

const getReadCountInBatch = (
	roomId: IRoom['_id'],
	messageId: IMessage['_id'],
	getMessageReadCounts: GetMessageReadCounts,
): Promise<{ readCount: number; success: true }> =>
	new Promise((resolve, reject) => {
		let batch = pendingReadCountBatches.get(roomId);
		if (!batch) {
			batch = { getMessageReadCounts, requests: new Map() };
			pendingReadCountBatches.set(roomId, batch);
			setTimeout(() => void flushReadCountBatch(roomId), 0);
		}

		const requests = batch.requests.get(messageId) ?? [];
		requests.push({ resolve, reject });
		batch.requests.set(messageId, requests);
	});

export const ReadCountBadge = ({ messageId, roomId, senderId, isTemp }: ReadCountBadgeProps): ReactElement | null => {
	const uid = useUserId();
	const room = useContext(RoomContext)?.room;
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const [isTooltipOpen, setIsTooltipOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const hideTooltipTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	const cancelScheduledTooltipClose = useCallback((): void => {
		if (hideTooltipTimerRef.current !== undefined) {
			clearTimeout(hideTooltipTimerRef.current);
			hideTooltipTimerRef.current = undefined;
		}
	}, []);

	const scheduleTooltipClose = useCallback((): void => {
		cancelScheduledTooltipClose();
		hideTooltipTimerRef.current = setTimeout(() => {
			setIsTooltipOpen(false);
			hideTooltipTimerRef.current = undefined;
		}, 400);
	}, [cancelScheduledTooltipClose]);

	const getMessageReadCounts = useEndpoint('POST', '/v1/chat.getMessageReadCounts');
	const getMessageReaders = useEndpoint('GET', '/v1/chat.getMessageReaders');

	const queryKey = ['read-count', roomId, messageId] as const;
	const readersQueryKey = ['message-readers', roomId, messageId] as const;
	const shouldFetch = Boolean(!isTemp && uid && uid === senderId && room && room._id === roomId && room.t !== 'd');

	const { data } = useQuery({
		queryKey,
		queryFn: () => getReadCountInBatch(roomId, messageId, getMessageReadCounts),
		staleTime: 15_000,
		enabled: shouldFetch,
	});

	const { data: readersData } = useQuery({
		queryKey: readersQueryKey,
		queryFn: () => getMessageReaders({ messageId, limit: 50 }),
		staleTime: 15_000,
		enabled: shouldFetch && isTooltipOpen,
	});

	useEffect(() => {
		const handler = (event: Event): void => {
			const { detail } = event as CustomEvent<{ rid?: string }>;
			if (!detail?.rid || detail.rid !== roomId) {
				return;
			}

			scheduleReadCountRefresh(roomId, getMessageReadCounts, queryClient);
			void queryClient.invalidateQueries({ queryKey: ['message-readers', roomId, messageId] });
		};

		window.addEventListener('read-counts-changed', handler);
		return () => {
			window.removeEventListener('read-counts-changed', handler);
		};
	}, [getMessageReadCounts, messageId, queryClient, roomId]);

	useEffect(
		() => () => {
			cancelScheduledTooltipClose();
		},
		[cancelScheduledTooltipClose],
	);

	const readCount = data?.readCount ?? 0;

	if (!shouldFetch || readCount <= 0) {
		return null;
	}

	return (
		<>
			<Box
				ref={ref}
				display='inline-flex'
				alignItems='center'
				height={20}
				width='max-content'
				maxWidth='100%'
				flexShrink={0}
				gap={4}
				fontSize='x12'
				color='hint'
				aria-label={`${t('Read_by')} ${readCount}`}
				title=''
				onMouseEnter={(e): void => {
					e.stopPropagation();
					e.preventDefault();

					cancelScheduledTooltipClose();
					setIsTooltipOpen(true);
				}}
				onMouseLeave={scheduleTooltipClose}
			>
				<Icon name='eye' size='x12' />
				{readCount}
			</Box>
			{isTooltipOpen && readersData && readersData.readers.length > 0 && ref.current && (
				<PositionAnimated visible={AnimatedVisibility.UNHIDING} anchor={ref} placement='top-middle' margin={8}>
					<Box data-rc-portal-tooltip display='inline-block' maxWidth='100%' style={{ pointerEvents: 'auto' }}>
						<Tooltip role='tooltip'>
							<ReadCountTooltip
								readers={readersData.readers}
								onTooltipMouseEnter={cancelScheduledTooltipClose}
								onTooltipMouseLeave={scheduleTooltipClose}
							/>
						</Tooltip>
					</Box>
				</PositionAnimated>
			)}
		</>
	);
};
