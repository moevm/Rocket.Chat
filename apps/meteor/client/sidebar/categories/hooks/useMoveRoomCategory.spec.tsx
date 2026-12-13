import { mockAppRoot } from '@rocket.chat/mock-providers';
import { act, renderHook } from '@testing-library/react';

import { useMoveRoomCategory } from './useMoveRoomCategory';

jest.mock('./useUserSidebarCategories', () => ({
	FAVORITES_TARGET: 'favorites',
	useUserSidebarCategories: () => ({ customCategories: [{ _id: 'target-category', name: 'Target category' }] }),
}));

it('removes a room from its personal category before showing the success notification', async () => {
	const events: string[] = [];

	const wrapper = mockAppRoot()
		.withJohnDoe()
		.withEndpoint('GET', '/v1/user-room-categories', () => ({ categories: [] }))
		.withEndpoint('POST', '/experimental/rooms.setCategory', () => {
			events.push('workspace-category');
			return { success: true };
		})
		.withEndpoint('POST', '/v1/user-room-categories/remove-room', () => {
			events.push('personal-category');
			return { success: true };
		})
		.withToastMessageDispatch(() => {
			events.push('toast');
		})
		.build();

	const { result } = renderHook(() => useMoveRoomCategory(), { wrapper });

	await act(async () => {
		await result.current.mutateAsync({
			room: { rid: 'room-id', name: 'Room', isFavorite: false },
			target: 'target-category',
			sourceUserCategoryName: 'Personal category',
		});
	});

	expect(events).toEqual(['workspace-category', 'personal-category', 'toast']);
});
