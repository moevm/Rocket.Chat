import { cronJobs } from '@rocket.chat/cron';
import type { IScheduledMessage } from '@rocket.chat/core-typings';
import type { Logger } from '@rocket.chat/logger';
import { Messages, ScheduledMessages, Rooms, Users } from '@rocket.chat/models';
import { Meteor } from 'meteor/meteor';

import { assertNoRestrictedEmojis } from '../lib/validateRestrictedEmojis';
import { executeSendMessage } from '../meteor-methods/messages/sendMessage';
import { settings } from '../settings';

const MAX_MESSAGES_PER_TICK = 50;
const CLEANUP_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export async function prepareScheduledMessageText(userId: string, rid: string, message: string): Promise<string> {
	const text = message.trim();
	if (!text) {
		throw new Meteor.Error('error-invalid-message', 'Message is empty', { method: 'scheduleMessage' });
	}

	if (text.length > (settings.get<number>('Message_MaxAllowedSize') ?? 0)) {
		throw new Meteor.Error('error-message-size-exceeded', 'Message size exceeds Message_MaxAllowedSize', {
			method: 'scheduleMessage',
		});
	}

	await assertNoRestrictedEmojis(userId, text, 'scheduleMessage');

	const room = await Rooms.findOneById(rid, { projection: { encrypted: 1 } });
	if (room?.encrypted && settings.get<boolean>('E2E_Enable') && !settings.get<boolean>('E2E_Allow_Unencrypted_Messages')) {
		throw new Meteor.Error('error-not-allowed', 'Not allowed to send un-encrypted messages in an encrypted room', {
			method: 'scheduleMessage',
		});
	}

	return text;
}

export const scheduledMessageJobName = (messageId: IScheduledMessage['_id']): string => `scheduled-message/${messageId}`;

async function sendClaimedScheduledMessage(scheduledMsg: IScheduledMessage, logger: Logger): Promise<void> {
	try {
		if (await Messages.findOneById(scheduledMsg._id, { projection: { _id: 1 } })) {
			await ScheduledMessages.updateStatus(scheduledMsg._id, 'sent', new Date());
			return;
		}

		const room = await Rooms.findOneById(scheduledMsg.rid);
		if (!room) {
			await ScheduledMessages.updateStatus(scheduledMsg._id, 'failed', undefined, 'Room not found');
			logger.warn(`Scheduled message ${scheduledMsg._id}: Room ${scheduledMsg.rid} not found`);
			return;
		}

		const user = await Users.findOneById(scheduledMsg.userId);
		if (!user) {
			await ScheduledMessages.updateStatus(scheduledMsg._id, 'failed', undefined, 'User not found');
			logger.warn(`Scheduled message ${scheduledMsg._id}: User ${scheduledMsg.userId} not found`);
			return;
		}

		await executeSendMessage(
			scheduledMsg.userId,
			{
				_id: scheduledMsg._id,
				rid: scheduledMsg.rid,
				msg: scheduledMsg.msg,
				...(scheduledMsg.tmid && { tmid: scheduledMsg.tmid }),
				...(scheduledMsg.tshow !== undefined && { tshow: scheduledMsg.tshow }),
				...(scheduledMsg.isImportant && { isImportant: true }),
			},
			{ previewUrls: scheduledMsg.previewUrls },
		);
		if (!(await Messages.findOneById(scheduledMsg._id, { projection: { _id: 1 } }))) {
			throw new Error('Scheduled message was not saved');
		}

		await ScheduledMessages.updateStatus(scheduledMsg._id, 'sent', new Date());
		logger.info(`Scheduled message ${scheduledMsg._id} sent successfully`);
	} catch (error) {
		if (await Messages.findOneById(scheduledMsg._id, { projection: { _id: 1 } })) {
			await ScheduledMessages.updateStatus(scheduledMsg._id, 'sent', new Date());
			return;
		}
		logger.error({
			msg: `Failed to send scheduled message ${scheduledMsg._id}`,
			err: error,
		});

		await ScheduledMessages.updateStatus(
			scheduledMsg._id,
			'failed',
			undefined,
			error instanceof Error ? error.message : String(error),
		);
	} finally {
		await cronJobs.remove(scheduledMessageJobName(scheduledMsg._id)).catch(() => undefined);
	}
}

export async function processScheduledMessageById(messageId: IScheduledMessage['_id'], logger: Logger): Promise<void> {
	const scheduledMsg = await ScheduledMessages.claimById(messageId, new Date());
	if (!scheduledMsg) {
		return;
	}

	await sendClaimedScheduledMessage(scheduledMsg, logger);
}

export async function scheduleScheduledMessageJob(messageId: IScheduledMessage['_id'], scheduledAt: Date): Promise<void> {
	const { SystemLogger } = await import('../lib/logger/system');
	const logger = SystemLogger;

	await cronJobs.addAtTimestamp(scheduledMessageJobName(messageId), scheduledAt, async () => {
		await processScheduledMessageById(messageId, logger);
	});
}

export async function cancelScheduledMessageJob(messageId: IScheduledMessage['_id']): Promise<void> {
	await cronJobs.remove(scheduledMessageJobName(messageId)).catch(() => undefined);
}

export async function processScheduledMessages(logger: Logger): Promise<void> {
	try {
		logger.debug(`Checking for scheduled messages at ${new Date().toISOString()}`);

		let processed = 0;

		while (processed < MAX_MESSAGES_PER_TICK) {
			const scheduledMsg = await ScheduledMessages.claimNextReadyToSend(new Date());
			if (!scheduledMsg) {
				break;
			}

			processed += 1;
			await sendClaimedScheduledMessage(scheduledMsg, logger);
		}

		if (processed > 0) {
			logger.info(`Processed ${processed} scheduled messages`);
		}

		await ScheduledMessages.deleteOldMessages(new Date(Date.now() - CLEANUP_AFTER_MS));
	} catch (error) {
		logger.error({
			msg: 'Error processing scheduled messages',
			err: error,
		});
	}
}

export async function scheduledMessagesCron(logger: Logger): Promise<void> {
	try {
		logger.info('Starting scheduled messages cron');

		await processScheduledMessages(logger);

		await cronJobs.add('Process scheduled messages', '* * * * *', async () => {
			await processScheduledMessages(logger);
		});

		logger.info('Scheduled messages cron job registered successfully');
	} catch (error) {
		logger.error({
			msg: 'Failed to start scheduled messages cron',
			err: error,
		});
		throw error;
	}
}
