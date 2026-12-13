import { Messages } from '@rocket.chat/models';

import { callbacks } from '../lib/callbacks';
import { afterRemoveFromRoomCallback } from '../lib/callbacks/afterRemoveFromRoomCallback';
import { SystemLogger } from '../lib/logger/system';
import { notifyOnMessageChange } from '../lib/notifyListener';

afterRemoveFromRoomCallback.add(
	async ({ removedUser }, room) => {
		if (!removedUser?._id || !room?._id) {
			return;
		}

		const query = {
			rid: room._id,
			isImportant: true,
			importantReadBy: removedUser._id,
		};
		const affectedMessages = await Messages.find(query, { projection: { _id: 1 } }).toArray();
		if (affectedMessages.length === 0) {
			return;
		}

		await Messages.updateMany(query, {
			$pull: { importantReadBy: removedUser._id },
		});
		await Promise.all(affectedMessages.map(({ _id }) => notifyOnMessageChange({ id: _id }))).catch((error) => {
			SystemLogger.error({ msg: 'Failed to notify clients about cleared important message reads', err: error });
		});
	},
	callbacks.priority.HIGH,
	'clear-important-message-read-status',
);
