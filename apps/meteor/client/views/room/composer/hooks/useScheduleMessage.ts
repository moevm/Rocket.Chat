import { useEndpoint } from '@rocket.chat/ui-contexts';
import { useMutation } from '@tanstack/react-query';

type ScheduleMessageParams = {
	roomId: string;
	message: string;
	scheduledAt: Date;
	tmid?: string;
	previewUrls?: string[];
	tshow?: boolean;
	isImportant?: boolean;
};

export const useScheduleMessage = () => {
	const scheduleMessage = useEndpoint('POST', '/v1/chat.scheduleMessage');

	return useMutation({
		mutationFn: async ({ roomId, message, scheduledAt, tmid, previewUrls, tshow, isImportant }: ScheduleMessageParams) => {
			const result = await scheduleMessage({
				roomId,
				message,
				scheduledAt: scheduledAt.toISOString(),
				tmid,
				previewUrls,
				tshow,
				isImportant,
			});
			return result.scheduledMessage;
		},
	});
};
